import Foundation
import StoreKit

@MainActor final class Billing {
    let monthly: String
    let lifetime: String
    let support: [String]
    private(set) var products: [String: Product] = [:]
    private(set) var checked = false
    private(set) var owned = false
    private(set) var expiration: Date?
    private(set) var busy = false
    private(set) var pending = false
    var message = "購入情報を確認しています"
    var changed: (() -> Void)?
    var monthlyActive: Bool { (expiration ?? .distantPast) > Date() }
    var adFree: Bool { owned || monthlyActive }
    var ids: [String] { [monthly,lifetime] + support }
    private var updates: Task<Void,Never>?
    init(monthly: String, lifetime: String, support: [String]) {
        self.monthly = monthly; self.lifetime = lifetime; self.support = support
    }
    func start() {
        guard updates == nil else {return}
        updates = Task { [weak self] in
            for await update in Transaction.updates {
                guard let self else {return}
                if case .verified(let tx) = update, self.ids.contains(tx.productID) {
                    await self.refreshEntitlements()
                    await tx.finish()
                }
            }
        }
    }
    func refreshEntitlements() async {
        var life = false, expiry: Date?
        var valid = true
        for await result in Transaction.currentEntitlements {
            switch result {
            case .verified(let tx):
                guard tx.revocationDate == nil, !tx.isUpgraded else {continue}
                if tx.productID == lifetime { life = true }
                if tx.productID == monthly, let end = tx.expirationDate, end > Date() { expiry = max(expiry ?? .distantPast,end) }
            case .unverified: valid = false
            }
        }
        if valid { owned = life; expiration = expiry; checked = true }
        else { checked = false; message = "購入情報を検証できません" }
        changed?()
    }
    func refresh() async {
        start()
        await refreshEntitlements()
        do {
            let fetched = try await Product.products(for: ids)
            products = Dictionary(uniqueKeysWithValues: fetched.map{($0.id,$0)})
            if checked { message = adFree ? "広告なし" : (products.isEmpty ? "商品情報を取得できません":"購入できます") }
        } catch { message = "商品情報を取得できません"; products = [:] }
        changed?()
    }
    func purchase(_ id: String) async throws -> Transaction? {
        guard !busy, ids.contains(id), let product = products[id] else { throw BillingError.unavailable }
        busy = true; pending = false; changed?()
        defer { busy = false; changed?() }
        switch try await product.purchase() {
        case .success(.verified(let tx)):
            guard tx.productID == id, tx.revocationDate == nil else { throw BillingError.unverified }
            await refreshEntitlements()
            await tx.finish()
            message = "購入が完了しました"
            return tx
        case .success(.unverified): throw BillingError.unverified
        case .pending: pending = true; message = "承認待ちです"; return nil
        case .userCancelled: message = "購入をキャンセルしました"; return nil
        @unknown default: throw BillingError.unavailable
        }
    }
    func restore() async throws {
        guard !busy else { throw BillingError.unavailable }
        busy = true; changed?(); defer { busy = false; changed?() }
        try await AppStore.sync(); await refresh()
    }
    enum BillingError: LocalizedError {
        case unavailable, unverified
        var errorDescription: String? { self == .unverified ? "購入を検証できません" : "購入情報を確認してください" }
    }
}
