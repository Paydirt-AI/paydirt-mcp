# Changelog

All notable changes to Paydirt MCP are documented here.

## 2.6.3

Plugin files only. The server code is unchanged from 2.6.2.

- Every install step and code snippet is written in the plugin's skill and its `reference/ios.md`. Tool results are used only for values: the app ID, the public key, the form IDs and the Slack link.
- The skill never creates scheduled tasks and never changes shell, git, package, Claude or MCP settings.
- The plugin README lists everything the plugin changes and runs in a project.
- The plugin listing has an icon and links to the docs, support and privacy policy.

## 2.6.2

Brings the npm package and this repository level with the hosted server at `https://mcp.paydirt.ai/mcp`, which already runs this version.

- Setup returns a `preview` of each form (name, where it appears, exact opening question) and tells the agent to show it in chat before building.
- Setup asks for Paydirt iOS SDK 2.3.1 and reads integration templates from that tag. It asked for 2.2.0 before.
- Every tool has a top-level `title`. The three setup tools are marked `destructiveHint: true` because setup can overwrite an existing app's delivery preference.
- Failed calls set `isError: true`.
- `paydirt_add_feedback_form` says that it can update a reused form and assign a Slack channel.
- Hosted tool list: `paydirt_setup` and `paydirt_finish_setup` are left out because they need a stdio setup session. Calls to them are still answered, and the stdio server run with `npx paydirt-mcp` lists them as before.
- Hosted OAuth rate limits are explicit and adjustable: `MCP_REGISTRATIONS_PER_HOUR` (300) and `MCP_OAUTH_REQUESTS_PER_15_MINUTES` (600).

## 2.5.3

- The Claude Code plugin connects to the hosted server at `https://mcp.paydirt.ai/mcp`. It used to launch `paydirt-mcp@2.5.2` from npm, a version that was never published, so the plugin's tools could not start.
- The plugin README says what the plugin contains, how sign-in works and what data setup sends.
- The `install-paydirt` skill asks for Paydirt iOS SDK 2.3.1 or newer and no longer suggests the npm fallback.
- The MCP Registry entry lists only the hosted server and has a plainer description. The entry used to name npm version 2.5.3, which is not on npm, so the registry rejected every publish after 2.3.0.

## 2.5.2

- Debug demo triggers: the first-run snippet also opens any requested form on demand when the app is launched with `-paydirt-demo cancellation|trial|feature`. There's no button and nothing in release builds.
- New `install_verification.demo_commands`: ready-to-run `xcrun simctl` (simulator) and `xcrun devicectl` (iPhone) launch commands, plus the Xcode scheme argument.
- On a developer's iPhone, the cancellation form also opens by itself on the first Debug launch.

## 2.5.1

- First-run demo: on first launch the real Subscription Cancellation form opens by itself over the app. There is no checklist, no navigation, and nothing stacked behind it. The developer answers once, the agent announces it with `paydirt_wait_for_response`, and that single response completes installation.
- The three-form setup check is still available as `install_verification.optional_full_check`, used only when the developer asks to test the other forms.

## 2.5.0 - 2026-10-11

- Agent-first onboarding: the agent proposes Subscription Cancellation, Trial Cancellation, and Suggest a Feature with cancel-flow evidence and the Slack-and-agent destination in one message, and creates nothing until the human confirms.
- Support user-scoped hosted OAuth grants: setup creates or reuses the app through ensure-ready from the inspected app identity, and the session keeps that app for later tool calls.
- Add `paydirt_set_delivery`, `paydirt_set_slack_channels`, and `paydirt_wait_for_response` (the one bounded wait, max 90 seconds). `paydirt_connect_slack` now requests manual channel selection and returns to `/slack/connected`.
- Setup no longer defaults delivery to coding agents; it returns `delivery_selection_required` with the exact question when no destination is saved.
- Reorder `agent_actions` for a live demo first: Slack starts in parallel, the Debug setup check opens automatically on first launch, and the first response is announced in chat.
- Shorten server instructions to under 1,500 characters, rewrite the install skill, and list the hosted endpoint as an MCP Registry remote.

## 2.4.0 - 2026-09-04

- Resume website-started onboarding with the exact app ID and reject a mismatched authorization result before saving credentials.
- Describe voice cancellation feedback, RevenueCat, Slack, and explicit installation intent consistently to agents.
- Verify every requested form, including cancellation-only and single-form installations, using Paydirt iOS 2.2.0 setup checks; save completion only after verified delivery.
- Respect customer-selected Slack channels and require completed Q&A rather than cancellation-only notifications.
- Preserve released MCP version headers, version-policy health results, and update guidance.
- Unify stdio and hosted HTTP release sources while retaining OAuth grant and per-session credential isolation.
- Update compatible runtime dependencies to resolve the verified fast-uri, Hono, and qs advisories.

## 2.3.1 - 2026-08-12

- Report the running MCP package version to the Paydirt API and through the
  MCP health check.
- Add a server-controlled compatibility policy that recommends updates while
  keeping supported older clients operational.
- Make `npx` installation examples check npm for a newer stable release when
  the coding agent restarts.

## 2.3.0 - 2026-08-12

- Move the Slack/coding-agent delivery choice into browser onboarding so setup
  cannot silently finish before a destination is selected.
- Provision `#paydirt-suggest-a-feature` and `#paydirt-cancellations` through
  Slack OAuth and route the three standard forms into their typed channels.
- Return the saved delivery preference and verified Slack channel assignments
  to the coding agent instead of asking for delivery again after installation.
- Include a post-verification daily brief with coding-agent delivery and add a read-only
  `paydirt_get_feedback_digest` tool with typed totals, prior-period change, and
  concise highlights for hosts with native scheduling.

## 2.2.0 - 2026-08-03

- Confirm cancellation and Suggest a Feature choices before authorization.
- Recommend Settings for Suggest a Feature while supporting app-specific
  successful-action placements that can be changed later.
- Release app credentials and forms without requiring Slack during browser setup.
- Require agents to show the installed form on a simulator or connected device
  before asking for Slack, coding-agent, or combined delivery.
- Make combined Slack and read-only coding-agent access the recommended delivery
  option without injecting responses or taking automatic action.
- Generate new installations against Paydirt iOS 2.0.4 or newer.

## 2.1.6 - 2026-07-31

- Combined Google and Slack authorization into the single browser setup gate.
- Updated generated installations to Paydirt iOS 2.0.2.
- Restored the familiar RevenueCat setup call and removed adapter terminology
  from the developer-facing flow.
- Made RevenueCat the automatic first choice when present and native StoreKit
  the default for other App Store subscription apps.
- Updated the official MCP SDK runtime and locked transitive dependencies with
  zero production advisories.

## 2.1.5 - 2026-07-30

- Create a new `#paydirt-cancellation-feedback` Slack channel by default.
- Use a numbered channel name rather than reusing an unrelated existing channel.

## 2.1.4 - 2026-07-30

- Create or reuse an app-specific Slack feedback channel during OAuth by default.
- Assign every installed form to the default Slack channel automatically.
- Make trial and paid subscription cancellation the default cancellation pair.

## 2.1.3 - 2026-07-30

- Require every successful agent installation to build and launch the host app.
- Return an exact Debug-only one-time presentation call for immediate verification.
- Require the agent to leave the test form visibly open without submitting it for the developer.

## 2.1.2 - 2026-07-30

- Preserve existing host-app feedback behavior while installing requested forms.
- Connect cancellation forms to the StoreKit, RevenueCat, Superwall, or app-owned subscription code already working in the app.
- Adapt small host-source bridges to installed provider APIs and omit unavailable optional metadata rather than blocking installation.
- Clarify Superwall CustomerInfo bridge compatibility and strengthen placement, setup, and distribution tests.

## 2.1.1 - 2026-07-30

- Add official MCP Registry ownership and package metadata.
- Add a public Claude Code plugin marketplace with the Paydirt workflow and pinned MCP server.
- Add a validated OpenAI plugin candidate and explicit remote-HTTPS submission gate.

## 2.1.0 - 2026-07-30

- Add non-blocking `paydirt_begin_setup` and `paydirt_finish_setup` authentication tools for local, remote, and headless agents.
- Keep `paydirt_setup` as a two-call compatibility alias.
- Store credentials with owner-only file permissions.
- Add first-class Codex installation instructions and public repository metadata.
- Document agent placement, subscription-provider, Slack, and raw-feedback workflows.

## 2.0.0 - 2026-07-29

- Add StoreKit, RevenueCat, Superwall, custom billing, and no-subscription installation contracts.
- Add idempotent named feedback forms with screen and in-app-action placement contracts.
- Require host-app edits, builds, test paths, and verified Slack assignment for completed installation.
