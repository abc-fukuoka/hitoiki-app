#!/usr/bin/env python3
# Adds a Share Extension target to the generated Capacitor iOS project (matomebox).
import os, pathlib, plistlib, re, sys

root = pathlib.Path(sys.argv[1])  # work/ios/App
bundle = "jp.abc.matomebox"
ext_bundle = bundle + ".ShareExtension"
group_id = "group." + bundle

ext_dir = root / "ShareExtension"
ext_dir.mkdir(parents=True, exist_ok=True)

(ext_dir / "ShareViewController.swift").write_text('''import UIKit
import UniformTypeIdentifiers

class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        extractAndOpen()
    }
    func extractAndOpen() {
        var urlString = ""
        var text = ""
        let group = DispatchGroup()
        if let items = extensionContext?.inputItems as? [NSExtensionItem] {
            for item in items {
                if let t = item.attributedContentText?.string, !t.isEmpty { text = t }
                for provider in item.attachments ?? [] {
                    if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                        group.enter()
                        provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { data, _ in
                            if let u = data as? URL { urlString = u.absoluteString }
                            else if let s = data as? String { urlString = s }
                            group.leave()
                        }
                    } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                        group.enter()
                        provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { data, _ in
                            if let s = data as? String { text = s }
                            group.leave()
                        }
                    }
                }
            }
        }
        group.notify(queue: .main) {
            if urlString.isEmpty, let m = text.range(of: "https?://[^ ]+", options: .regularExpression) {
                urlString = String(text[m])
            }
            let defaults = UserDefaults(suiteName: "''' + group_id + '''")
            defaults?.set(urlString, forKey: "sharedURL")
            defaults?.set(text, forKey: "sharedText")
            defaults?.synchronize()
            if let url = URL(string: "matomebox://share") {
                var responder: UIResponder? = self
                while responder != nil {
                    if let app = responder as? UIApplication {
                        app.open(url, options: [:], completionHandler: nil)
                        break
                    }
                    responder = responder?.next
                }
            }
            self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
        }
    }
}
''')

info = {
    "CFBundleDisplayName": "まとめ箱",
    "CFBundleExecutable": "$(EXECUTABLE_NAME)",
    "CFBundleIdentifier": "$(PRODUCT_BUNDLE_IDENTIFIER)",
    "CFBundleInfoDictionaryVersion": "6.0",
    "CFBundleName": "$(PRODUCT_NAME)",
    "CFBundlePackageType": "XPC!",
    "CFBundleShortVersionString": "$(MARKETING_VERSION)",
    "CFBundleVersion": "$(CURRENT_PROJECT_VERSION)",
    "NSExtension": {
        "NSExtensionAttributes": {
            "NSExtensionActivationRule": {
                "NSExtensionActivationSupportsWebURLWithMaxCount": 1,
                "NSExtensionActivationSupportsWebPageWithMaxCount": 1,
                "NSExtensionActivationSupportsText": True,
            }
        },
        "NSExtensionPointIdentifier": "com.apple.share-services",
        "NSExtensionPrincipalClass": "$(PRODUCT_MODULE_NAME).ShareViewController",
    },
}
with open(ext_dir / "Info.plist", "wb") as f:
    plistlib.dump(info, f)

ent = {"com.apple.security.application-groups": [group_id]}
with open(ext_dir / "ShareExtension.entitlements", "wb") as f:
    plistlib.dump(ent, f)
with open(root / "App" / "App.entitlements", "wb") as f:
    plistlib.dump(ent, f)

# Main app URL scheme
app_info_path = root / "App" / "Info.plist"
with open(app_info_path, "rb") as f:
    app_info = plistlib.load(f)
app_info["CFBundleDevelopmentRegion"]="ja"
app_info["CFBundleLocalizations"]=["ja","en"]
app_info["CFBundleURLTypes"] = [{"CFBundleURLName": bundle, "CFBundleURLSchemes": ["matomebox"]}]
with open(app_info_path, "wb") as f:
    plistlib.dump(app_info, f)

# AppDelegate: deliver shared URL to JS
delegate = root / "App" / "AppDelegate.swift"
src = delegate.read_text()
if "pendingShare" not in src:
    helper = '''
    func deliverClipboard() {
        guard UIPasteboard.general.hasURLs || UIPasteboard.general.hasStrings else { return }
        guard let raw = UIPasteboard.general.string, let m = raw.range(of: "https?://[^ ]+", options: .regularExpression) else { return }
        let url = String(raw[m])
        let defaults = UserDefaults.standard
        if defaults.string(forKey: "lastClipboardURL") == url { return }
        defaults.set(url, forKey: "lastClipboardURL")
        let escaped = url.replacingOccurrences(of: "\\\\", with: "\\\\\\\\").replacingOccurrences(of: "'", with: "\\\\'")
        for delay in [0.8, 2.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                if let vc = self.window?.rootViewController as? CAPBridgeViewController {
                    vc.bridge?.webView?.evaluateJavaScript("window.__mbClipboardUrl='\(escaped)';if(window.NativeEvents){NativeEvents({type:'shared',data:{url:'\(escaped)'}})}", completionHandler: nil)
                }
            }
        }
    }
    func deliverPendingShare() {
        let defaults = UserDefaults(suiteName: "''' + group_id + '''")
        guard let url = defaults?.string(forKey: "sharedURL"), !url.isEmpty else { return }
        defaults?.removeObject(forKey: "sharedURL")
        defaults?.synchronize()
        let escaped = url.replacingOccurrences(of: "\\\\", with: "\\\\\\\\").replacingOccurrences(of: "'", with: "\\\\'")
        for delay in [0.5, 1.5, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                if let vc = self.window?.rootViewController as? CAPBridgeViewController {
                    vc.bridge?.webView?.evaluateJavaScript("if(window.NativeEvents){NativeEvents({type:'shared',data:{url:'\\(escaped)'}})}", completionHandler: nil)
                }
            }
        }
    }
'''
    src = src.replace("import Capacitor", "import Capacitor\nimport UIKit")
    # insert helper before final closing brace of class: before last }
    idx = src.rstrip().rfind("}")
    src = src[:idx] + helper + src[idx:]
    # call on open url and on become active: hook into existing methods if present
    src = re.sub(r"(func application\(_ app: UIApplication, open url: URL[^{]*\{)",
                 r"\1\n        deliverPendingShare()", src, count=1)
    src = re.sub(r"(func applicationDidBecomeActive\(_ application: UIApplication\) \{)",
                 r"\1\n        deliverPendingShare(); deliverClipboard()", src, count=1)
    if "applicationDidBecomeActive" not in src:
        idx = src.rstrip().rfind("}")
        src = src[:idx] + "\n    func applicationDidBecomeActive(_ application: UIApplication) { deliverPendingShare(); deliverClipboard() }\n" + src[idx:]
    delegate.write_text(src)

# --- pbxproj manipulation ---
pbx_path = root / "App.xcodeproj" / "project.pbxproj"
t = pbx_path.read_text()
if "ShareExtension" in t:
    print("ShareExtension already present")
    sys.exit(0)

def uid(n):
    return ("AA%022d" % n)

ids = {k: uid(i + 1) for i, k in enumerate([
    "extTarget", "extProduct", "extGroup", "vcFile", "vcBuild", "infoFile", "entFile",
    "sourcesPhase", "frameworksPhase", "resourcesPhase", "configList", "configDebug", "configRelease",
    "proxy", "dependency", "embedPhase", "embedBuild", "appEntFile",
])}

objects = f"""
\t\t{ids['vcBuild']} /* ShareViewController.swift in Sources */ = {{isa = PBXBuildFile; fileRef = {ids['vcFile']} /* ShareViewController.swift */; }};
\t\t{ids['embedBuild']} /* ShareExtension.appex in Embed App Extensions */ = {{isa = PBXBuildFile; fileRef = {ids['extProduct']} /* ShareExtension.appex */; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};
\t\t{ids['vcFile']} /* ShareViewController.swift */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = ShareViewController.swift; sourceTree = "<group>"; }};
\t\t{ids['infoFile']} /* Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};
\t\t{ids['entFile']} /* ShareExtension.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = ShareExtension.entitlements; sourceTree = "<group>"; }};
\t\t{ids['appEntFile']} /* App.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = App.entitlements; sourceTree = "<group>"; }};
\t\t{ids['extProduct']} /* ShareExtension.appex */ = {{isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = ShareExtension.appex; sourceTree = BUILT_PRODUCTS_DIR; }};
\t\t{ids['extGroup']} /* ShareExtension */ = {{
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t{ids['vcFile']} /* ShareViewController.swift */,
\t\t\t\t{ids['infoFile']} /* Info.plist */,
\t\t\t\t{ids['entFile']} /* ShareExtension.entitlements */,
\t\t\t);
\t\t\tpath = ShareExtension;
\t\t\tsourceTree = "<group>";
\t\t}};
\t\t{ids['sourcesPhase']} /* Sources */ = {{
\t\t\tisa = PBXSourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t\t{ids['vcBuild']} /* ShareViewController.swift in Sources */,
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
\t\t{ids['frameworksPhase']} /* Frameworks */ = {{
\t\t\tisa = PBXFrameworksBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
\t\t{ids['resourcesPhase']} /* Resources */ = {{
\t\t\tisa = PBXResourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
\t\t{ids['embedPhase']} /* Embed App Extensions */ = {{
\t\t\tisa = PBXCopyFilesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tdstPath = "";
\t\t\tdstSubfolderSpec = 13;
\t\t\tfiles = (
\t\t\t\t{ids['embedBuild']} /* ShareExtension.appex in Embed App Extensions */,
\t\t\t);
\t\t\tname = "Embed App Extensions";
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
\t\t{ids['proxy']} /* PBXContainerItemProxy */ = {{
\t\t\tisa = PBXContainerItemProxy;
\t\t\tcontainerPortal = PROJECTID /* Project object */;
\t\t\tproxyType = 1;
\t\t\tremoteGlobalIDString = {ids['extTarget']};
\t\t\tremoteInfo = ShareExtension;
\t\t}};
\t\t{ids['dependency']} /* PBXTargetDependency */ = {{
\t\t\tisa = PBXTargetDependency;
\t\t\ttarget = {ids['extTarget']} /* ShareExtension */;
\t\t\ttargetProxy = {ids['proxy']} /* PBXContainerItemProxy */;
\t\t}};
\t\t{ids['extTarget']} /* ShareExtension */ = {{
\t\t\tisa = PBXNativeTarget;
\t\t\tbuildConfigurationList = {ids['configList']} /* Build configuration list for PBXNativeTarget "ShareExtension" */;
\t\t\tbuildPhases = (
\t\t\t\t{ids['sourcesPhase']} /* Sources */,
\t\t\t\t{ids['frameworksPhase']} /* Frameworks */,
\t\t\t\t{ids['resourcesPhase']} /* Resources */,
\t\t\t);
\t\t\tbuildRules = (
\t\t\t);
\t\t\tdependencies = (
\t\t\t);
\t\t\tname = ShareExtension;
\t\t\tproductName = ShareExtension;
\t\t\tproductReference = {ids['extProduct']} /* ShareExtension.appex */;
\t\t\tproductType = "com.apple.product-type.app-extension";
\t\t}};
"""

# project object id
m = re.search(r"rootObject = ([A-F0-9]{24})", t)
project_id = m.group(1)
objects = objects.replace("PROJECTID", project_id)

# insert objects before closing of objects dict: before "\t};\n\trootObject"
t = t.replace("\t};\n\trootObject", objects + "\t};\n\trootObject", 1)

# build configurations for extension
def config(cid, name):
    return f"""\t\t{cid} /* {name} */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tCODE_SIGN_ENTITLEMENTS = ShareExtension/ShareExtension.entitlements;
\t\t\t\tCODE_SIGN_STYLE = Manual;
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tGENERATE_INFOPLIST_FILE = NO;
\t\t\t\tINFOPLIST_FILE = ShareExtension/Info.plist;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 15.0;
\t\t\t\tLD_RUNPATH_SEARCH_PATHS = (
\t\t\t\t\t"$(inherited)",
\t\t\t\t\t"@executable_path/Frameworks",
\t\t\t\t\t"@executable_path/../../Frameworks",
\t\t\t\t);
\t\t\t\tMARKETING_VERSION = 1.0.0;
\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = {ext_bundle};
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t\tSKIP_INSTALL = YES;
\t\t\t\tSWIFT_VERSION = 5.0;
\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";
\t\t\t}};
\t\t\tname = {name};
\t\t}};
"""
config_list = f"""\t\t{ids['configList']} /* Build configuration list for PBXNativeTarget "ShareExtension" */ = {{
\t\t\tisa = XCConfigurationList;
\t\t\tbuildConfigurations = (
\t\t\t\t{ids['configDebug']} /* Debug */,
\t\t\t\t{ids['configRelease']} /* Release */,
\t\t\t);
\t\t\tdefaultConfigurationIsVisible = 0;
\t\t\tdefaultConfigurationName = Release;
\t\t}};
"""
t = t.replace("\t};\n\trootObject", config(ids['configDebug'], "Debug") + config(ids['configRelease'], "Release") + config_list + "\t};\n\trootObject", 1)

# add ext group + app entitlements to main group children: find mainGroup
mg = re.search(r"mainGroup = ([A-F0-9]{24})", t).group(1)
# insert into that group's children list (first children = ( after its definition)
pattern = re.compile(r"(" + mg + r"[^=]*= \{\s*isa = PBXGroup;\s*children = \()")
t, n = pattern.subn(r"\1\n\t\t\t\t" + ids['extGroup'] + " /* ShareExtension */,", t, count=1)
assert n == 1, "main group insert failed"

# add target to project targets list
t, n = re.subn(r"(targets = \(\s*\n)", r"\1\t\t\t\t" + ids['extTarget'] + " /* ShareExtension */,\n", t, count=1)
assert n == 1

# App target: add dependency + embed phase. Find PBXNativeTarget with name = App;
app_target = re.search(r"([A-F0-9]{24}) /\* App \*/ = \{\s*isa = PBXNativeTarget;(.*?)\n\t\t\};", t, re.S)
assert app_target, "app target not found"
block = app_target.group(2)
new_block = block
new_block = re.sub(r"(buildPhases = \(\n)", r"\1\t\t\t\t" + ids['embedPhase'] + " /* Embed App Extensions */,\n", new_block, count=1)
if "dependencies = (\n\t\t\t);" in new_block:
    new_block = new_block.replace("dependencies = (\n\t\t\t);",
        "dependencies = (\n\t\t\t\t" + ids['dependency'] + " /* PBXTargetDependency */,\n\t\t\t);", 1)
else:
    new_block = re.sub(r"(dependencies = \(\n)", r"\1\t\t\t\t" + ids['dependency'] + " /* PBXTargetDependency */,\n", new_block, count=1)
t = t[:app_target.start(2)] + new_block + t[app_target.end(2):]

# App target build settings: entitlements + manual signing profile handled at export; add CODE_SIGN_ENTITLEMENTS to configs containing PRODUCT_BUNDLE_IDENTIFIER = jp.abc.matomebox
t = t.replace("PRODUCT_BUNDLE_IDENTIFIER = " + bundle + ";",
              "CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = " + bundle + ";")

t = t.replace("knownRegions = (", "knownRegions = (\n\t\t\t\tja,", 1)
pbx_path.write_text(t)
print("ShareExtension target added")
