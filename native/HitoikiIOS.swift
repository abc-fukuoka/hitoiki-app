import Capacitor
import Foundation
import StoreKit
import Security
import GoogleMobileAds
import UserMessagingPlatform
import UIKit

@objc(HitoikiIOSBilling)
final class HitoikiIOSBilling: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HitoikiIOSBilling"
    let jsName = "HitoikiIOSBilling"
    let pluginMethods: [CAPPluginMethod] = ["initializeBilling","getEntitlement","getProducts","purchase","restore"].map{CAPPluginMethod(name:$0,returnType:CAPPluginReturnPromise)!}
    @MainActor private lazy var billing = Billing(monthly:"hitoiki_monthly_100",lifetime:"hitoiki_lifetime_500",support:[100,300,500,1000,3000,5000,10000].map{"hitoiki_support_\($0)"})
    @MainActor private func state() -> [String:Any] {
        ["lifetime":billing.owned,"monthlyActive":billing.monthlyActive,"monthlyExpiresAt":(billing.expiration?.timeIntervalSince1970 ?? 0)*1000]
    }
    @objc func initializeBilling(_ call: CAPPluginCall) { Task { @MainActor in await billing.refresh(); call.resolve() } }
    @objc func getEntitlement(_ call: CAPPluginCall) { Task { @MainActor in
        await billing.refreshEntitlements()
        guard billing.checked else {call.reject("unverified");return}
        call.resolve(state())
    }}
    @objc func getProducts(_ call: CAPPluginCall) { Task { @MainActor in
        await billing.refresh()
        call.resolve(["products":billing.products.values.map{["id":$0.id,"priceText":$0.displayPrice]}])
    }}
    @objc func purchase(_ call: CAPPluginCall) { Task { @MainActor in
        guard let id=call.getString("productId"),let rid=call.getString("requestId") else {call.reject("invalid-request");return}
        do {
            guard let tx=try await billing.purchase(id) else {call.reject(billing.pending ? "pending" : "cancelled");return}
            var result=state(); result["requestId"]=rid; result["transactionId"]=String(tx.id); result["productId"]=id; result["state"]="completed"; call.resolve(result)
        } catch {call.reject(error.localizedDescription)}
    }}
    @objc func restore(_ call: CAPPluginCall) { Task { @MainActor in
        guard let rid=call.getString("requestId") else {call.reject("invalid-request");return}
        do {try await billing.restore();guard billing.checked else {call.reject("unverified");return};var result=state();result["requestId"]=rid;call.resolve(result)}
        catch {call.reject(error.localizedDescription)}
    }}
}
@objc(HitoikiIOSInvite)
final class HitoikiIOSInvite: CAPPlugin, CAPBridgedPlugin {
    let identifier="HitoikiIOSInvite", jsName="HitoikiInvite"
    let pluginMethods: [CAPPluginMethod] = ["readRegistry","loadCode","storeCode","clearCode"].map{CAPPluginMethod(name:$0,returnType:CAPPluginReturnPromise)!}
    private let query: [String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"jp.abc.hitoiki.invite",kSecAttrAccount as String:"code"]
    @objc func loadCode(_ call: CAPPluginCall) {
        var q=query;q[kSecReturnData as String]=true;q[kSecMatchLimit as String]=kSecMatchLimitOne
        var value: CFTypeRef?
        let status=SecItemCopyMatching(q as CFDictionary,&value)
        if status==errSecItemNotFound {call.resolve(["code":""]);return}
        guard status==errSecSuccess,let data=value as? Data,let code=String(data:data,encoding:.utf8) else {call.reject("storage");return}
        call.resolve(["code":code])
    }
    @objc func storeCode(_ call: CAPPluginCall) {
        guard let code=call.getString("code"),code.range(of:"^ABC-[A-F0-9]{32}$",options:.regularExpression) != nil else {call.reject("invalid");return}
        let data=Data(code.utf8)
        var status=SecItemUpdate(query as CFDictionary,[kSecValueData as String:data] as CFDictionary)
        if status==errSecItemNotFound {var q=query;q[kSecValueData as String]=data;q[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;status=SecItemAdd(q as CFDictionary,nil)}
        call.resolve(["ok":status==errSecSuccess])
    }
    @objc func clearCode(_ call: CAPPluginCall) {let s=SecItemDelete(query as CFDictionary);call.resolve(["ok":s==errSecSuccess || s==errSecItemNotFound])}
    @objc func readRegistry(_ call: CAPPluginCall) {
        guard let url=URL(string:"https://abc-fukuoka.github.io/invite-codes.json") else {call.reject("url");return}
        var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:9);req.setValue("no-cache",forHTTPHeaderField:"Cache-Control")
        URLSession.shared.dataTask(with:req){data,response,error in
            guard error==nil,let data,data.count<=262144,let r=response as? HTTPURLResponse,r.statusCode==200,r.url?.host=="abc-fukuoka.github.io",let raw=String(data:data,encoding:.utf8),let dateString=r.value(forHTTPHeaderField:"Date") else {call.reject("registry");return}
            let f=DateFormatter();f.locale=Locale(identifier:"en_US_POSIX");f.timeZone=TimeZone(secondsFromGMT:0);f.dateFormat="EEE, dd MMM yyyy HH:mm:ss z"
            guard let date=f.date(from:dateString) else {call.reject("server-time");return}
            call.resolve(["json":raw,"serverTime":Int64(date.timeIntervalSince1970*1000)])
        }.resume()
    }
}
@objc(HitoikiIOSOpen)
final class HitoikiIOSOpen: CAPPlugin, CAPBridgedPlugin, FullScreenContentDelegate {
    let identifier="HitoikiIOSOpen", jsName="HitoikiIOSOpen"
    let pluginMethods: [CAPPluginMethod] = ["preload","presentAd","isLoaded"].map{CAPPluginMethod(name:$0,returnType:CAPPluginReturnPromise)!}
    @MainActor private var ad: AppOpenAd?
    @MainActor private var loadedAt=Date.distantPast
    @MainActor private var showing: CAPPluginCall?
    @objc func preload(_ call: CAPPluginCall) {Task { @MainActor in
        guard ConsentInformation.shared.canRequestAds,let id=call.getString("adId"),id.range(of:"^ca-app-pub-[0-9]+/[0-9]+$",options:.regularExpression) != nil else {call.reject("no-consent-or-unit");return}
        do {ad=try await AppOpenAd.load(with:id,request:Request());loadedAt=Date();call.resolve(["ok":true])} catch {call.reject(error.localizedDescription)}
    }}
    @objc func isLoaded(_ call: CAPPluginCall) {Task { @MainActor in call.resolve(["value":ad != nil && Date().timeIntervalSince(loadedAt)<14400])}}
    @objc func presentAd(_ call: CAPPluginCall) {Task { @MainActor in
        guard ConsentInformation.shared.canRequestAds,UIApplication.shared.applicationState == .active,let a=ad,Date().timeIntervalSince(loadedAt)<14400,showing==nil,let host=bridge?.viewController,host.presentedViewController==nil,(call.getDouble("deadlineMs") ?? 0) > Date().timeIntervalSince1970*1000 else {call.reject("unavailable");return}
        showing=call;ad=nil;a.fullScreenContentDelegate=self;a.present(from:host)
    }}
    func adDidDismissFullScreenContent(_ ad: FullScreenPresentingAd) {Task { @MainActor in showing?.resolve(["ok":true]);showing=nil}}
    func ad(_ ad: FullScreenPresentingAd,didFailToPresentFullScreenContentWithError error: Error) {Task { @MainActor in showing?.reject(error.localizedDescription);showing=nil}}
}
