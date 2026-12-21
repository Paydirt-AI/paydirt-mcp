# RevenueCat adapter

Use this only when the app already uses RevenueCat. Create a new file named `PaydirtRevenueCatAdapter.swift` in the app target and put the whole code block below in it, unchanged.

Source: https://github.com/Paydirt-AI/paydirt-ios, tag 2.3.1, `IntegrationTemplates/PaydirtRevenueCatAdapter.swift` (MIT). It is written out here so nothing is fetched from the network.

```swift
import Foundation
import Paydirt
import RevenueCat
import UIKit

/// Copy this file into a RevenueCat host app. It restores the familiar
/// `Paydirt.enableRevenueCatIntegration(...)` API without adding RevenueCat as
/// a dependency of the Paydirt package.
///
/// This template is source, not a package-version requirement. Keep the host
/// app's installed RevenueCat version. If that version uses older callback or
/// model names, adapt this file to the APIs already compiling in the app and
/// omit unavailable optional metadata. An older RevenueCat version must not
/// trigger an upgrade or block the cancellation integration.
final class PaydirtRevenueCatAdapter: NSObject, PurchasesDelegate {
    static let shared = PaydirtRevenueCatAdapter()

    private weak var originalDelegate: PurchasesDelegate?
    private var cancellationFormId: String?
    private var trialCancellationFormId: String?
    private var foregroundObserver: NSObjectProtocol?

    func start(
        cancellationFormId: String? = nil,
        trialCancellationFormId: String? = nil
    ) {
        self.cancellationFormId = cancellationFormId
        self.trialCancellationFormId = trialCancellationFormId
        if Purchases.shared.delegate !== self {
            originalDelegate = Purchases.shared.delegate
            Purchases.shared.delegate = self
        }

        if let foregroundObserver {
            NotificationCenter.default.removeObserver(foregroundObserver)
        }
        foregroundObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.refresh()
        }
        refresh()
    }

    // Preserve optional delegate callbacks supported by the host's installed
    // RevenueCat version, including promoted-purchase callbacks.
    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || originalDelegate?.responds(to: selector) == true
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        if originalDelegate?.responds(to: selector) == true { return originalDelegate }
        return super.forwardingTarget(for: selector)
    }

    func purchases(_ purchases: Purchases, receivedUpdated customerInfo: CustomerInfo) {
        originalDelegate?.purchases?(purchases, receivedUpdated: customerInfo)
        handle(customerInfo)
    }

    private func refresh() {
        Task {
            guard let customerInfo = try? await Purchases.shared.customerInfo() else { return }
            handle(customerInfo)
        }
    }

    private func handle(_ customerInfo: CustomerInfo) {
        let cancelled = customerInfo.entitlements.active.values
            .filter { entitlement in
                guard let expirationDate = entitlement.expirationDate else { return false }
                // Do not label billing trouble or an unknown nonrenewing state
                // as a voluntary cancellation.
                return !entitlement.willRenew && expirationDate > Date()
                    && entitlement.unsubscribeDetectedAt != nil
                    && entitlement.billingIssueDetectedAt == nil
            }
            .sorted { lhs, rhs in
                let left = lhs.unsubscribeDetectedAt ?? lhs.expirationDate ?? .distantPast
                let right = rhs.unsubscribeDetectedAt ?? rhs.expirationDate ?? .distantPast
                return left > right
            }

        for entitlement in cancelled {
            Task {
                let product = await Purchases.shared.products([entitlement.productIdentifier]).first
                let isTrial = entitlement.periodType == .trial
                let expirationKey = entitlement.expirationDate.map {
                    String(Int($0.timeIntervalSince1970))
                } ?? "unknown"

                var details: [String: Any] = [
                    "store": String(describing: entitlement.store),
                    "is_sandbox": entitlement.isSandbox,
                    "ownership_type": String(describing: entitlement.ownershipType),
                "cancellation_evidence": "unsubscribe_detected",
                ]
                if let value = entitlement.latestPurchaseDate {
                    details["latest_purchase_date"] = ISO8601DateFormatter().string(from: value)
                }
                if let value = entitlement.originalPurchaseDate {
                    details["original_purchase_date"] = ISO8601DateFormatter().string(from: value)
                }
                let others = cancelled.filter { $0.identifier != entitlement.identifier }
                if !others.isEmpty {
                    details["other_cancelled_product_ids"] = others.map(\.productIdentifier)
                }

                Paydirt.handleSubscriptionCancellation(
                    PaydirtSubscriptionCancellation(
                        provider: .revenueCat,
                        productId: entitlement.productIdentifier,
                        entitlementId: entitlement.identifier,
                        userId: customerInfo.originalAppUserId,
                        isTrial: isTrial,
                        periodType: Self.periodTypeName(entitlement.periodType),
                        localizedPrice: product?.localizedPriceString,
                        catalogPrice: product.map { NSDecimalNumber(decimal: $0.price).doubleValue },
                        currencyCode: product?.currencyCode,
                        billingPeriod: product?.subscriptionPeriod.map(Self.billingPeriod),
                        expirationDate: entitlement.expirationDate,
                        cancellationDetectedAt: entitlement.unsubscribeDetectedAt,
                        deduplicationId: "revenuecat_\(entitlement.productIdentifier)_\(expirationKey)",
                        additionalMetadata: details
                    ),
                    cancellationFormId: cancellationFormId,
                    trialCancellationFormId: trialCancellationFormId
                )
            }
        }
    }

    private static func periodTypeName(_ type: PeriodType) -> String {
        switch type {
        case .trial: return "Trial"
        case .intro: return "Intro"
        case .normal: return "Normal"
        case .prepaid: return "Prepaid"
        @unknown default: return "Unknown"
        }
    }

    private static func billingPeriod(_ period: SubscriptionPeriod) -> String {
        let unit: String
        switch period.unit {
        case .day: unit = "day"
        case .week: unit = "week"
        case .month: unit = "month"
        case .year: unit = "year"
        @unknown default: unit = "period"
        }
        return "\(period.value) \(unit)"
    }
}

public extension Paydirt {
    /// Enables cancellation detection using the RevenueCat version already in
    /// the host app. Call this after configuring both RevenueCat and Paydirt.
    static func enableRevenueCatIntegration(
        cancellationFormId: String? = nil,
        trialCancellationFormId: String? = nil
    ) {
        PaydirtRevenueCatAdapter.shared.start(
            cancellationFormId: cancellationFormId,
            trialCancellationFormId: trialCancellationFormId
        )
    }

    /// Instance convenience retained for apps upgrading from Paydirt 1.x.
    func enableRevenueCatIntegration(
        cancellationFormId: String? = nil,
        trialCancellationFormId: String? = nil
    ) {
        Self.enableRevenueCatIntegration(
            cancellationFormId: cancellationFormId,
            trialCancellationFormId: trialCancellationFormId
        )
    }
}
```
