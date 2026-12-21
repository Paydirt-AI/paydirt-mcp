# Paydirt iOS code reference

The code for step 3 of the `install-paydirt` skill. Everything here is for Paydirt iOS SDK 2.3.1 or newer (iOS 15.0 or later).

Placeholders come from the `paydirt_begin_setup` result:

| Placeholder | Value |
|---|---|
| `<SDK_KEY>` | `public_sdk_key` |
| `<APP_ID>` | `app_id` |
| `<CANCELLATION_FORM_ID>` | `id` of the form whose `use_case` is `subscription_cancellation` |
| `<TRIAL_FORM_ID>` | `id` of the form whose `use_case` is `trial_cancellation` |
| `<FEATURE_FORM_ID>` | `id` of the form whose `use_case` is `feature_request` |
| `<FORM_ID>` | `id` of any other form, such as one from `paydirt_add_feedback_form` |

Leave out any line whose form was not created.

## 1. Add the package

Paydirt is one Swift package with no dependencies of its own: `https://github.com/Paydirt-AI/paydirt-ios`, product `Paydirt`, from version `2.3.1`. It bundles its own privacy manifest, so do not copy one into the app.

Add it the way the project already manages dependencies:

- **Xcode project (`.xcodeproj`)**: add a remote Swift package reference to that URL with "up to next major" from `2.3.1`, and add the `Paydirt` product to the app target's package dependencies and its Frameworks build phase.
- **`Package.swift`**:

  ```swift
  .package(url: "https://github.com/Paydirt-AI/paydirt-ios", from: "2.3.1")
  // in the app target's dependencies:
  .product(name: "Paydirt", package: "paydirt-ios")
  ```

- **XcodeGen or Tuist**: add the same package and product in `project.yml` or `Project.swift`, then regenerate.
- **CocoaPods-only project**: a CocoaPods app can also hold Swift packages, so prefer the Xcode project route above. If the team wants a pod, point it at the tag:

  ```ruby
  pod 'Paydirt', :git => 'https://github.com/Paydirt-AI/paydirt-ios.git', :tag => '2.3.1'
  ```

Do not upgrade, replace, or remove any other package.

## 2. Configure at app entry

Put this where the app already sets up its other services: the `App` initializer, or `application(_:didFinishLaunchingWithOptions:)`.

```swift
import Paydirt

Paydirt.configure(apiKey: "<SDK_KEY>", theme: .automatic)
Paydirt.prefetchForms(formIds: ["<CANCELLATION_FORM_ID>", "<TRIAL_FORM_ID>", "<FEATURE_FORM_ID>"])
```

`theme` can be `.automatic` (follows light and dark mode), `.light`, or `.dark`. If the app has its own user ID, pass it once it is known:

```swift
Paydirt.setUserId(currentUserId)
```

## 3. Microphone text

Voice answers need a microphone usage string. If the app has none, add:

- Key: `NSMicrophoneUsageDescription`
- Value: `Used to record voice feedback`

Put it in `Info.plist`, or as the build setting `INFOPLIST_KEY_NSMicrophoneUsageDescription` when the project generates its Info.plist. Keep an existing string as it is.

## 4. Cancellation hookup

Pick one, by what the app already uses. Call it after Paydirt and the purchase SDK are both configured.

Paydirt decides whether to ask. It stays quiet for promotional grants, for a cancellation detected more than 14 days ago, and for one it already asked the same person about. So a hookup that compiles may still show nothing for an old test account.

### A. The app uses RevenueCat

1. Copy `reference/PaydirtRevenueCatAdapter.swift` from this skill into the app target. Keep the RevenueCat version the app already has. If that version names a symbol differently, adapt the copied file to the names that compile in this app, and leave out any optional detail that version does not offer.
2. Call:

   ```swift
   Paydirt.enableRevenueCatIntegration(
       cancellationFormId: "<CANCELLATION_FORM_ID>",
       trialCancellationFormId: "<TRIAL_FORM_ID>"
   )
   ```

The copied file becomes the `Purchases` delegate and forwards every call to the delegate the app already had. If the app's own delegate cannot safely be wrapped, use C with the RevenueCat values instead.

### B. The app uses StoreKit directly

This also covers apps where Superwall only presents paywalls.

```swift
Paydirt.enableStoreKitIntegration(
    productIds: ["<every auto-renewable subscription product ID>"],
    cancellationFormId: "<CANCELLATION_FORM_ID>",
    trialCancellationFormId: "<TRIAL_FORM_ID>"
)
```

### C. The app reports its own confirmed cancellations

Call this from the place where the app already knows a subscription or trial was cancelled. Pass the four price fields (`localizedPrice`, `catalogPrice`, `currencyCode`, `billingPeriod`); leave one out only when the app cannot provide it.

With RevenueCat values:

```swift
let product = await Purchases.shared.products([entitlement.productIdentifier]).first
let period = product?.subscriptionPeriod.map { period -> String in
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

Paydirt.handleSubscriptionCancellation(
    PaydirtSubscriptionCancellation(
        provider: .revenueCat,
        productId: entitlement.productIdentifier,
        entitlementId: entitlement.identifier,
        userId: customerInfo.originalAppUserId,
        isTrial: entitlement.periodType == .trial,
        localizedPrice: product?.localizedPriceString,
        catalogPrice: product.map { NSDecimalNumber(decimal: $0.price).doubleValue },
        currencyCode: product?.currencyCode,
        billingPeriod: period,
        expirationDate: entitlement.expirationDate,
        cancellationDetectedAt: entitlement.unsubscribeDetectedAt
    ),
    cancellationFormId: "<CANCELLATION_FORM_ID>",
    trialCancellationFormId: "<TRIAL_FORM_ID>"
)
```

With the app's own billing values:

```swift
Paydirt.handleSubscriptionCancellation(
    PaydirtSubscriptionCancellation(
        provider: .custom,
        productId: productId,
        userId: currentUserId,
        isTrial: isTrial,
        localizedPrice: localizedPrice,   // "$39.99"
        catalogPrice: catalogPrice,       // 39.99
        currencyCode: currencyCode,       // "USD"
        billingPeriod: billingPeriod,     // "1 year"
        expirationDate: expirationDate
    ),
    cancellationFormId: "<CANCELLATION_FORM_ID>",
    trialCancellationFormId: "<TRIAL_FORM_ID>"
)
```

After the first real cancellation answer arrives, read it back and check that it shows a price.

## 5. Suggest a Feature, and any other form

Add the call at the confirmed place. Keep whatever that button or row already does.

```swift
Button("Suggest a Feature") {
    Paydirt.presentForm(
        formId: "<FEATURE_FORM_ID>",
        metadata: ["paydirt_placement": "settings"]
    )
}
```

For a form from `paydirt_add_feedback_form`, use the same call with `<FORM_ID>` and a `paydirt_placement` that names the place:

- On a tap: put the call inside the tap handler.
- After an action succeeds: put it in the success path, not before the action and not on failure.
- When a screen appears: present only after the screen is visible, and guard it so one visit opens the form once.

Pass `userId:` as well when the app has a user ID and has not called `Paydirt.setUserId`.

## 6. Debug-only demo trigger

Put this in a body that runs once the app's first screen is ready, after `Paydirt.configure`: the root view's `.onAppear` or `.task`, or the end of `application(_:didFinishLaunchingWithOptions:)`. It opens one real form on the first launch of a Debug build, and again whenever the app is launched with a `-paydirt-demo` argument. Nothing inside `#if DEBUG` ships in a release build.

```swift
#if DEBUG
// Paydirt demo (Debug builds only). Opens a form once on first launch, and again
// whenever the app is launched with: -paydirt-demo cancellation|trial|feature
let paydirtDemoForms: [String: (id: String, type: String)] = [
    "cancellation": ("<CANCELLATION_FORM_ID>", "subscription_cancellation"),
    "trial": ("<TRIAL_FORM_ID>", "trial_cancellation"),
    "feature": ("<FEATURE_FORM_ID>", "feature_request"),
]
let paydirtFirstRunKey = "paydirt.install-test.<APP_ID>"
let paydirtDemo = UserDefaults.standard.string(forKey: "paydirt-demo")
    ?? (UserDefaults.standard.bool(forKey: paydirtFirstRunKey) ? nil : "cancellation")
if let demo = paydirtDemo, let form = paydirtDemoForms[demo] {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.75) {
        Paydirt.presentForm(
            formId: form.id,
            metadata: ["paydirt_install_test": true, "feedback_type": form.type, "source": "debug_demo"],
            onSubmission: { _ in UserDefaults.standard.set(true, forKey: paydirtFirstRunKey) }
        )
    }
}
#endif
```

Keep only the rows for forms that were created. The first-launch default is `"cancellation"`; if that form was not created, use `"trial"`, and if neither was, `"feature"`.

## 7. Launch commands

Open a form again without touching the app's UI. These work only in a Debug build that contains the trigger above.

```bash
xcrun simctl launch --terminate-running-process booted <BUNDLE_ID> -paydirt-demo cancellation
```

```bash
xcrun devicectl device process launch --terminate-existing --device <DEVICE_ID> <BUNDLE_ID> -paydirt-demo cancellation
```

Use `trial` or `feature` in place of `cancellation` for the other forms. `<BUNDLE_ID>` is the app's `PRODUCT_BUNDLE_IDENTIFIER`, and `<DEVICE_ID>` comes from `xcrun devicectl list devices`. In Xcode, the same argument goes under Product → Scheme → Edit Scheme → Run → Arguments.

To make the first-launch demo open again:

```swift
UserDefaults.standard.removeObject(forKey: "paydirt.install-test.<APP_ID>")
```
