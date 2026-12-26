import base64, json, os, subprocess, sys, time, urllib.request, urllib.error

API = "https://api.appstoreconnect.apple.com/v1"
BUNDLE = "jp.abc.hitoiki"

def b64url(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def token():
    now = int(time.time())
    head = b64url(json.dumps({"alg": "ES256", "kid": os.environ["ASC_KEY_ID"], "typ": "JWT"}, separators=(",", ":")).encode())
    body = b64url(json.dumps({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"}, separators=(",", ":")).encode())
    msg = f"{head}.{body}"
    sig = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", "/tmp/AuthKey.p8"], input=msg.encode())
    # DER ECDSA signature -> raw r||s
    assert sig[0] == 0x30
    i = 2
    if sig[1] & 0x80:
        i += sig[1] & 0x7f
    assert sig[i] == 0x02
    rl = sig[i + 1]; r = sig[i + 2:i + 2 + rl]; i += 2 + rl
    assert sig[i] == 0x02
    sl = sig[i + 1]; s = sig[i + 2:i + 2 + sl]
    raw = r.lstrip(b"\0").rjust(32, b"\0") + s.lstrip(b"\0").rjust(32, b"\0")
    return f"{msg}.{b64url(raw)}"

TOK = None
def call(method, path, payload=None):
    global TOK
    if TOK is None:
        TOK = token()
    data = json.dumps(payload).encode() if payload else None
    req = urllib.request.Request(API + path, data=data, method=method, headers={"Authorization": f"Bearer {TOK}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            body = resp.read()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        print(f"ASC API {method} {path} failed: {e.code} {e.read().decode()[:2000]}")
        raise

def setup():
    # pre-clean stale ephemeral CI certs/profiles (cert limit)
    try:
        for prof in call("GET", "/profiles?limit=200")["data"]:
            if " CI " in prof["attributes"].get("name",""):
                try: call("DELETE", f"/profiles/{prof['id']}")
                except Exception: pass
        for cert in call("GET", "/certificates?filter[certificateType]=IOS_DISTRIBUTION&limit=200")["data"]:
            try: call("DELETE", f"/certificates/{cert['id']}"); print("Deleted stale distribution certificate")
            except Exception as e: print(f"Stale cert delete failed: {e}")
    except Exception as e:
        print(f"Pre-clean failed: {e}")
    subprocess.check_call(["openssl", "req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", "/tmp/dist.key", "-out", "/tmp/dist.csr", "-subj", "/CN=Hitoiki CI/O=ABC/C=JP"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    csr = open("/tmp/dist.csr").read()
    cert = call("POST", "/certificates", {"data": {"type": "certificates", "attributes": {"certificateType": "IOS_DISTRIBUTION", "csrContent": csr}}})["data"]
    cert_id = cert["id"]
    open("/tmp/dist.cer", "wb").write(base64.b64decode(cert["attributes"]["certificateContent"]))
    bundles = [b for b in call("GET", f"/bundleIds?filter[identifier]={BUNDLE}")["data"] if b["attributes"]["identifier"] == BUNDLE]
    bundle_id = bundles[0]["id"]
    # App Groups capability (for share extension) - ignore failures
    try:
        call("POST", "/bundleIdCapabilities", {"data": {"type": "bundleIdCapabilities", "attributes": {"capabilityType": "APP_GROUPS"}, "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bundle_id}}}}})
    except Exception as e:
        print(f"AppGroups capability: {e}")
    name = f"Hitoiki CI {os.environ.get('GITHUB_RUN_ID', 'local')}"
    prof = call("POST", "/profiles", {"data": {"type": "profiles", "attributes": {"name": name, "profileType": "IOS_APP_STORE"}, "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bundle_id}}, "certificates": {"data": [{"type": "certificates", "id": cert_id}]}}}})["data"]
    uuid = prof["attributes"]["uuid"]
    dest = os.path.expanduser("~/Library/MobileDevice/Provisioning Profiles")
    os.makedirs(dest, exist_ok=True)
    open(os.path.join(dest, uuid + ".mobileprovision"), "wb").write(base64.b64decode(prof["attributes"]["profileContent"]))
    kc = "/tmp/ci.keychain-db"
    subprocess.call(["security", "delete-keychain", kc])
    subprocess.check_call(["security", "create-keychain", "-p", "ci", kc])
    subprocess.check_call(["security", "set-keychain-settings", "-lut", "21600", kc]); subprocess.check_call(["security", "default-keychain", "-d", "user", "-s", kc]); subprocess.check_call(["security", "unlock-keychain", "-p", "ci", kc])
    subprocess.check_call(["security", "import", "/tmp/dist.key", "-k", kc, "-A"])
    subprocess.check_call(["security", "import", "/tmp/dist.cer", "-k", kc, "-A"])
    subprocess.check_call(["security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", "ci", kc])
    out = subprocess.check_output(["security", "list-keychains", "-d", "user"]).decode()
    chains = [kc] + [ln.strip().strip('"') for ln in out.splitlines() if ln.strip()]
    subprocess.check_call(["security", "list-keychains", "-d", "user", "-s"] + chains)
    ext_profile_name = ""
    ext_bundle = os.environ.get("EXT_BUNDLE", "")
    if ext_bundle:
        eb = [b for b in call("GET", f"/bundleIds?filter[identifier]={ext_bundle}")["data"] if b["attributes"]["identifier"] == ext_bundle]
        if not eb:
            eb = [call("POST", "/bundleIds", {"data": {"type": "bundleIds", "attributes": {"identifier": ext_bundle, "name": "MatomeBox ShareExtension", "platform": "IOS"}}})["data"]]
        ext_id = eb[0]["id"]
        try:
            call("POST", "/bundleIdCapabilities", {"data": {"type": "bundleIdCapabilities", "attributes": {"capabilityType": "APP_GROUPS"}, "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": ext_id}}}}})
        except Exception as e:
            print(f"Ext AppGroups capability: {e}")
        ext_profile_name = name + " ShareExtension"
        eprof = call("POST", "/profiles", {"data": {"type": "profiles", "attributes": {"name": ext_profile_name, "profileType": "IOS_APP_STORE"}, "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": ext_id}}, "certificates": {"data": [{"type": "certificates", "id": cert_id}]}}}})["data"]
        euuid = eprof["attributes"]["uuid"]
        open(os.path.join(dest, euuid + ".mobileprovision"), "wb").write(base64.b64decode(eprof["attributes"]["profileContent"]))
        print(f"Installed extension profile {ext_profile_name}")
    with open(os.environ["GITHUB_ENV"], "a") as f:
        f.write(f"PROFILE_NAME={name}\nCERT_ID={cert_id}\nPROFILE_ID={prof['id']}\nEXT_PROFILE_NAME={ext_profile_name}\n")
    print(f"Installed distribution certificate and profile {name}")

def cleanup():
    for kind, env in (("profiles", "PROFILE_ID"), ("certificates", "CERT_ID")):
        if os.environ.get(env):
            try:
                call("DELETE", f"/{kind}/{os.environ[env]}")
                print(f"Deleted {kind[:-1]}")
            except Exception as e:
                print(f"Cleanup {kind} failed: {e}")

if __name__ == "__main__":
    cleanup() if len(sys.argv) > 1 and sys.argv[1] == "cleanup" else setup()
