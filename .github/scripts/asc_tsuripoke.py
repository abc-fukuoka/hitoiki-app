import base64, json, os, subprocess, sys, time, urllib.request, urllib.error, urllib.parse

API = "https://api.appstoreconnect.apple.com/v1"
BUNDLE = "jp.abc.tsuripoke"
GROUP_NAME = "ABC Internal Testing"

def b64url(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def token():
    now = int(time.time())
    head = b64url(json.dumps({"alg": "ES256", "kid": os.environ["ASC_KEY_ID"], "typ": "JWT"}, separators=(",", ":")).encode())
    body = b64url(json.dumps({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"}, separators=(",", ":")).encode())
    msg = f"{head}.{body}"
    sig = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", "/tmp/AuthKey.p8"], input=msg.encode())
    i = 2
    if sig[1] & 0x80:
        i += sig[1] & 0x7f
    rl = sig[i + 1]; r = sig[i + 2:i + 2 + rl]; i += 2 + rl
    sl = sig[i + 1]; s = sig[i + 2:i + 2 + sl]
    raw = r.lstrip(b"\0").rjust(32, b"\0") + s.lstrip(b"\0").rjust(32, b"\0")
    return f"{msg}.{b64url(raw)}"

TOK = None
def call(method, path, payload=None):
    global TOK
    if TOK is None:
        TOK = token()
    data = json.dumps(payload).encode() if payload else None
    req = urllib.request.Request(API + path, data=data, method=method,
        headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            body = resp.read()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        print(f"ASC API {method} {path} failed: {e.code} {e.read().decode()[:1500]}")
        raise

def rows(path):
    out = []
    while path:
        page = call("GET", path)
        out += page["data"]
        nxt = page.get("links", {}).get("next")
        path = nxt[len(API):] if nxt else None
    return out

def ensure_bundle():
    found = [b for b in rows(f"/bundleIds?filter[identifier]={BUNDLE}&limit=200")
             if b["attributes"]["identifier"] == BUNDLE]
    if found:
        print("Bundle ID exists")
        return found[0]["id"]
    created = call("POST", "/bundleIds", {"data": {"type": "bundleIds", "attributes": {
        "identifier": BUNDLE, "name": "TsuriPoke", "platform": "IOS"}}})["data"]
    print("Bundle ID created")
    return created["id"]

def find_app():
    found = [a for a in rows(f"/apps?filter[bundleId]={BUNDLE}&limit=200")
             if a["attributes"]["bundleId"] == BUNDLE]
    return found[0]["id"] if found else None

def setup():
    bundle_id = ensure_bundle()
    app_id = find_app()
    if not app_id:
        print("APP_RECORD_MISSING: create the app in App Store Connect (name TsuriPoke / bundle jp.abc.tsuripoke), then rerun")
        sys.exit(2)
    # clean only our own stale CI profiles
    for prof in rows("/profiles?limit=200"):
        if prof["attributes"].get("name", "").startswith("TsuriPoke CI"):
            try: call("DELETE", f"/profiles/{prof['id']}")
            except Exception: pass
    subprocess.check_call(["openssl", "req", "-new", "-newkey", "rsa:2048", "-nodes",
        "-keyout", "/tmp/dist.key", "-out", "/tmp/dist.csr", "-subj", "/CN=TsuriPoke CI/O=ABC/C=JP"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    csr = open("/tmp/dist.csr").read()
    cert = call("POST", "/certificates", {"data": {"type": "certificates", "attributes": {
        "certificateType": "IOS_DISTRIBUTION", "csrContent": csr}}})["data"]
    open("/tmp/dist.cer", "wb").write(base64.b64decode(cert["attributes"]["certificateContent"]))
    name = f"TsuriPoke CI {os.environ.get('GITHUB_RUN_ID', 'local')}"
    prof = call("POST", "/profiles", {"data": {"type": "profiles", "attributes": {
        "name": name, "profileType": "IOS_APP_STORE"}, "relationships": {
        "bundleId": {"data": {"type": "bundleIds", "id": bundle_id}},
        "certificates": {"data": [{"type": "certificates", "id": cert["id"]}]}}}})["data"]
    dest = os.path.expanduser("~/Library/MobileDevice/Provisioning Profiles")
    os.makedirs(dest, exist_ok=True)
    open(os.path.join(dest, prof["attributes"]["uuid"] + ".mobileprovision"), "wb").write(
        base64.b64decode(prof["attributes"]["profileContent"]))
    kc = "/tmp/ci.keychain-db"
    subprocess.call(["security", "delete-keychain", kc])
    subprocess.check_call(["security", "create-keychain", "-p", "ci", kc])
    subprocess.check_call(["security", "set-keychain-settings", "-lut", "21600", kc])
    subprocess.check_call(["security", "default-keychain", "-d", "user", "-s", kc])
    subprocess.check_call(["security", "unlock-keychain", "-p", "ci", kc])
    subprocess.check_call(["security", "import", "/tmp/dist.key", "-k", kc, "-A"])
    subprocess.check_call(["security", "import", "/tmp/dist.cer", "-k", kc, "-A"])
    subprocess.check_call(["security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", "ci", kc])
    out = subprocess.check_output(["security", "list-keychains", "-d", "user"]).decode()
    chains = [kc] + [ln.strip().strip('"') for ln in out.splitlines() if ln.strip()]
    subprocess.check_call(["security", "list-keychains", "-d", "user", "-s"] + chains)
    with open(os.environ["GITHUB_ENV"], "a") as f:
        f.write(f"PROFILE_NAME={name}\nCERT_ID={cert['id']}\nPROFILE_ID={prof['id']}\nAPP_ID={app_id}\n")
    print("Signing ready")

def cleanup():
    for kind, env in (("profiles", "PROFILE_ID"), ("certificates", "CERT_ID")):
        if os.environ.get(env):
            try:
                call("DELETE", f"/{kind}/{os.environ[env]}")
                print(f"Deleted {kind[:-1]}")
            except Exception as e:
                print(f"Cleanup {kind} failed: {e}")

def confirm():
    """Wait for build VALID, ensure internal group + tester, add build."""
    app_id = find_app()
    build_no = os.environ["BUILD_NUMBER"]
    build = None
    for _ in range(80):
        matches = [b for b in rows(f"/builds?filter[app]={app_id}&limit=200")
                   if b["attributes"]["version"] == build_no]
        if matches:
            build = matches[0]
            state = build["attributes"]["processingState"]
            print("Build state:", state)
            if state == "VALID":
                break
            if state in ("INVALID", "FAILED"):
                sys.exit("Build invalid")
        time.sleep(15)
    else:
        sys.exit("Build not VALID yet; check later without re-uploading")
    # export compliance: no non-exempt encryption
    try:
        call("PATCH", f"/builds/{build['id']}", {"data": {"type": "builds", "id": build["id"],
            "attributes": {"usesNonExemptEncryption": False}}})
        print("Export compliance set")
    except Exception as e:
        print("Export compliance patch failed (Info.plist already declares it):", e)
    groups = [g for g in rows(f"/apps/{app_id}/betaGroups?limit=200")
              if g["attributes"].get("name") == GROUP_NAME]
    if groups:
        group = groups[0]
    else:
        group = call("POST", "/betaGroups", {"data": {"type": "betaGroups", "attributes": {
            "name": GROUP_NAME, "isInternalGroup": True},
            "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
        print("Internal group created")
    # ensure tester (account holder email from env) is in group
    email = os.environ.get("TESTER_EMAIL", "")
    if email:
        testers = rows(f"/betaGroups/{group['id']}/betaTesters?limit=200")
        if not any(t["attributes"].get("email") == email for t in testers):
            try:
                call("POST", "/betaTesters", {"data": {"type": "betaTesters", "attributes": {
                    "email": email, "firstName": "Genki", "lastName": "Tsukamoto"},
                    "relationships": {"betaGroups": {"data": [{"type": "betaGroups", "id": group["id"]}]}}}})
                print("Tester added")
            except Exception as e:
                print("Tester add failed:", e)
    enrolled = any(b["id"] == build["id"] for b in rows(f"/betaGroups/{group['id']}/builds?limit=200"))
    if not enrolled:
        call("POST", f"/betaGroups/{group['id']}/relationships/builds",
             {"data": [{"type": "builds", "id": build["id"]}]})
    print(f"TESTFLIGHT_READY build {build_no} in {GROUP_NAME}")

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "setup"
    {"setup": setup, "cleanup": cleanup, "confirm": confirm}[cmd]()
