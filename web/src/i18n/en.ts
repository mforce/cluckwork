// The English catalog — the SOURCE OF TRUTH and the fallback (#182). Namespaced
// by area. Keys are camelCase; values are sentence-case UI copy. Adding a key
// here extends the compile-time key type (see types/i18next.d.ts), so a t("typo")
// is a build error.
export const en = {
  common: {
    swipeColumns: "Swipe columns ↔",
    // #908 — the setup lists' table also scrolls vertically within a bounded
    // region (the bottom inspector docks below it), so the phone cue names
    // both axes instead of `swipeColumns`' columns-only claim.
    swipeColumnsScrollRows: "Swipe columns ↔ · Scroll rows ↕",
    // #908 — shown in the bottom inspector before any row is selected.
    inspectorEmptyPrompt: "Select a row to see its details",
    // #908 — the bottom inspector's own aria-label, e.g. "Customer details".
    inspectorLabel: "{{entity}} details",
    whatDoesTermMean: "What does “{{term}}” mean?",
    // #494 — the record-history cell shown on the list screens. "Last changed"
    // appears only when something happened after creation.
    "recordHistory.createdBy": "Created by {{email}} on {{at}}",
    "recordHistory.lastChangedBy": "Last changed by {{email}} on {{at}}",
    // #494 — when the record became official. Shown even when the person who
    // submitted or confirmed it is the same person who created it, because that
    // case is excluded from "last changed by" and the instant would be lost.
    "recordHistory.submittedAt": "Submitted {{at}}",
    "recordHistory.confirmedAt": "Confirmed {{at}}",
    // #493 — the per-row link to this record's full audit trail (AuditPage,
    // entity-scoped). Deliberately not "History": StockPage already has a
    // "History" toggle for the inventory movement ledger on the same row, a
    // different trail, and the two must not read as the same affordance.
    "recordHistory.viewHistoryLink": "Audit history",
    // #493 review (codex) — Egg lots specifically: the ONLY audit action
    // ever written against an EggLot's own entityId is a manual write-off
    // or recount (RecordEggLotMovementHandler). Creation is recorded
    // against the Daily Entry that produced the lot, allocation/restoration
    // against the Sales Order — never against the lot itself. "Audit
    // history" on this one screen would promise a full lifecycle the data
    // can't deliver: a normal, never-adjusted lot shows nothing at all.
    // Distinct, honest label for StockPage only; the other five screens
    // (which DO have a Create event against themselves, #494) keep the
    // shared "Audit history" label above.
    "recordHistory.viewAdjustmentHistoryLink": "Adjustment history",
    recordHistoryHeader: "History",
    // #653 — ProvenanceCell's one-line relative phrase, on the FARM's
    // calendar (relativeTime.ts). "Today"/"Yesterday" have no count; the rest
    // route through i18next's own plural resolution, count 1 landing on
    // `_one` and falling back to the base key otherwise (the repo's
    // established form — see equalsEggs_one above). `daysAgo` never receives
    // count 1 (that's "Yesterday"), so it carries no `_one` variant.
    "relativeTime.today": "Today",
    "relativeTime.yesterday": "Yesterday",
    "relativeTime.daysAgo": "{{count}} days ago",
    "relativeTime.weeksAgo": "{{count}} weeks ago",
    "relativeTime.weeksAgo_one": "{{count}} week ago",
    "relativeTime.monthsAgo": "{{count}} months ago",
    "relativeTime.monthsAgo_one": "{{count}} month ago",
    cancel: "Cancel",
    save: "Save",
    close: "Close",
    delete: "Delete",
    edit: "Edit",
    add: "Add",
    confirm: "Confirm",
    loading: "Loading…",
    working: "Working…",
    // The Help page's one line on busy buttons (#236) — kept beside `working`,
    // the announcement it explains.
    workingHint:
      "A spinning button means the save is still working — pressing it again will not record the same thing twice.",
    retry: "retry",
    required: "Required",
    optional: "Optional",
    actions: "Actions",
    search: "Search",
    all: "All",
    none: "None",
    yes: "Yes",
    no: "No",
    // #655 — EmptyState's "filtered to nothing" action, shared by every
    // screen: it always means the same thing (reset this screen's own
    // filters to their defaults), so it lives once here rather than once per
    // namespace.
    clearFiltersButton: "Clear filters",
  },
  auth: {
    loginNextHeading: "Next: approve {{app}}",
    loginNextHeadingUnnamed: "Next: approve an app",
    loginNextHeadingVerified: "Next: approve {{app}} from {{domain}}",
    loginNextBody: "After you sign in, you see what it asks for and choose whether to allow it.",
    title: "Cluckwork",
    shellEyebrow: "Poultry farm management",
    shellTagline: "Daily entry · Stock · Sales",
    loginShellFooter: "Farm code identifies the farm you are signing into.",
    setPasswordShellFooter: "Set your password before entering the farm.",
    farmCode: "Farm code",
    // #535 — the device remembers every farm code that has SUCCESSFULLY signed
    // in here, so a phone shared between farms offers them instead of retyping.
    recentFarms: "Recent farms",
    // #587 — the per-entry destructive control and its confirmation dialog.
    forgetFarm: "Forget {{farmCode}}",
    forgetFarmTitle: "Forget {{farmCode}}?",
    forgetFarmBody:
      "This removes {{farmCode}} from Recent farms on this device. It does not change your account or other device preferences.",
    forgetFarmConfirm: "Forget farm",
    // #535 — shown ONLY when the code arrived in the ?farm= link rather than
    // from the operator. A same-origin link would otherwise substitute a farm
    // code silently while the password manager autofills for the origin.
    farmFromLink: "Signing in to farm: {{farmCode}}",
    unknownFarmCode: "That farm code is not recognised. Check it and try again.",
    farmSuspended: "This farm is suspended. Contact your administrator.",
    email: "Email",
    password: "Password",
    signIn: "Sign in",
    signingIn: "Signing in…",
    secondFactorTitle: "Enter your authenticator code",
    secondFactorIntro:
      "Open the authenticator app on your phone and enter the 6-digit code it shows for Cluckwork. Without your phone, enter one of your recovery codes.",
    secondFactorCode: "Authenticator code or recovery code",
    secondFactorSubmit: "Verify",
    secondFactorVerifying: "Verifying…",
    secondFactorBack: "Back to sign in",
    // #1285 — passkey sign-in (#1283 "Sign-in A") and the passkey at the second step.
    farmCodeHint: "Required with your password.",
    passkeySignIn: "Sign in with a passkey",
    passkeyFarmCodeOptional: "You can leave the farm code blank when using a passkey.",
    passkeySignInCancelled: "Passkey sign-in was cancelled. Try again or use your password.",
    passkeyLimited_one:
      "Too many passkey requests from this network. Try again in {{count}} minute, or use your password.",
    passkeyLimited_other:
      "Too many passkey requests from this network. Try again in {{count}} minutes, or use your password.",
    passkeySecondTitle: "Verify your sign-in",
    passkeySecondIntro: "Use a passkey to finish signing in.",
    passkeySecondConfirmed: "{{farm}} · Password confirmed",
    passkeySecondSubmit: "Use a passkey",
    passkeySecondUseCode: "Use an authenticator code",
    passkeySecondOnly: "No authenticator app is set up. Your password alone cannot finish signing in.",
    passkeySecondOff:
      "Passkeys are off at this web address, and your account has no authenticator app. Ask an Owner of your farm to remove your passkeys, then sign in with your password.",
    passkeySecondCancelled: "The passkey check was cancelled. Try again.",
    passkeySecondIpHost: "Passkeys don't work at an IP address. Open Cluckwork at your farm's web address to use your passkey.",
    passkeyRenewing: "Getting a new passkey request…",
    passkeySecondUnsupported: "This browser cannot use passkeys. Use another browser or device.",
    passkeyBrowserFailed: "This browser or device could not use the passkey. Try again, or use another way to sign in.",
    passkeyStepUpBrowserFailed: "This browser or device could not use the passkey. Try again.",
    // #1443 — step-up confirmation with a passkey in dialogs and /connect.
    passkeyStepUpIntro: "Use your passkey to confirm this action.",
    passkeyStepUpUsePasswordCode: "Use password and authenticator code",
    passkeyStepUpOnly: "No authenticator app is set up. Your password alone cannot confirm this action.",
    passkeyStepUpCancelled: "Passkey check was cancelled. Nothing changed.",
    passkeyStepUpOff:
      "Passkeys are off at this web address, and your account has no authenticator app. Open Cluckwork at a web address where passkeys are on, or ask an Owner to remove your passkeys.",
    // #1444 — one-time passkey suggestion after a password sign-in (#1283 "pk-suggestion" pick A).
    passkeySuggestionTitle: "Sign in faster with a passkey",
    passkeySuggestionBody: "Use your fingerprint, face or device PIN instead of typing your password.",
    passkeySuggestionFallback: "You can still use your password.",
    passkeySuggestionFallbackWithApp: "You can still use your password with an authenticator code.",
    passkeySuggestionCreate: "Create passkey",
    passkeySuggestionNotNow: "Not now",
    passkeySuggestionShellFooter: "You can add a passkey anytime in Account › Security.",
    secondFactorIncorrect:
      "That code did not work. If you just used it, wait for the next one.",
    secondFactorClockHint:
      "Still not working? Check that your phone sets its time automatically.",
    secondFactorKeyUnavailable:
      "Authenticator codes can't be checked for this account right now. Enter one of your recovery codes.",
    secondFactorExpired: "Your sign-in expired. Sign in again.",
    secondFactorThrottled:
      "Too many wrong authenticator codes for this account. Use a recovery code or try again later.",
    // #1279 — the server's Retry-After, rounded up.
    secondFactorThrottledMinutes_one:
      "Too many wrong authenticator codes for this account. Use a recovery code or try again in {{count}} minute.",
    secondFactorThrottledMinutes_other:
      "Too many wrong authenticator codes for this account. Use a recovery code or try again in {{count}} minutes.",
    secondFactorThrottledHours_one:
      "Too many wrong authenticator codes for this account. Use a recovery code or try again in {{count}} hour.",
    secondFactorThrottledHours_other:
      "Too many wrong authenticator codes for this account. Use a recovery code or try again in {{count}} hours.",
    // #1279 — step-up and change-password, for a user with two-factor authentication on.
    secondFactorRequired: "Enter the code from your authenticator app, or a recovery code.",
    stepUpRetry: "That did not go through. Wait for the next code from your authenticator app and try again.",
    invalidCredentials: "Invalid email or password.",
    credentialsSuperseded: "Your credentials changed. Please sign in again.",
    accountDisabled: "Your account has been disabled.",
    // #532 — the per-farm refresh cookie: several farms hold sessions in this
    // browser and the tab could not pick one. Treated like the other terminal
    // 401s — the tab is torn down and the login page's farm-code field handles
    // the choice (the picker that would make this self-service is #535's job).
    farmSelectionRequired:
      "This browser holds sessions for several farms. Choose a farm and sign in.",
    tooManyAttempts:
      "Too many sign-in attempts. Please wait a few minutes and try again.",
    apiDown: "Could not sign in. Is the API running?",
    // #309 — the request body exceeded the server's byte cap (413), which in
    // practice means an implausibly long email/password.
    credentialsTooLong: "That's too long — check your email and password.",
    // #283 follow-up — shown on the login form when a FAILED sign-in reports
    // that the default account still has no Owner. Base data ships in the
    // migrations but no credential ever does, so a fresh install has nobody for
    // the operator to sign in as. Deliberately names no command — see the
    // comment in Login.tsx.
    // Says ADMINISTRATOR, never "no accounts" (PR #363 review): the condition
    // is specifically that the DEFAULT ACCOUNT has no Owner, and a non-Owner
    // user can exist without one and sign in perfectly well — so the broader
    // claim would be false in a reachable state.
    noAdminYet:
      "No administrator yet. This farm hasn't finished first-time setup, so "
      + "there's no administrator account to sign in with.",
    // No command here on purpose — see the comment in Login.tsx. Whoever set the
    // server up runs a one-time setup step; the README carries the exact steps.
    noAdminYetHint:
      "Ask whoever set up this server to create the first administrator. The "
      + "setup steps are in the project README.",
    // #283 — the first-run "set your password" screen (SetPasswordPage),
    // shown instead of the app shell whenever the signed-in user's token
    // carries must_change_password. Reuses /auth/change-password: the
    // operator already knows the generated temporary password.
    setPasswordHeading: "Set your password",
    setPasswordHint:
      "This is your first sign-in. Set a new password to continue — the "
      + "temporary one won't work again after this.",
    temporaryPasswordLabel: "Temporary password",
    setPasswordNewLabel: "New password (min {{min}} chars)",
    setPasswordConfirmLabel: "Confirm new password",
    setPasswordButton: "Set password",
    setPasswordSubmitting: "Setting password…",
    setPasswordSignOut: "Sign out",
    setPasswordMismatchError: "The new passwords don't match.",
    setPasswordTooShortError: "The new password must be at least {{min}} characters.",
  },
  // #798 — the consent screen for connected apps (/connect), compact direction D.
  connect: {
    title: "Let {{app}} act as you?",
    titleMore: "Let {{app}} do more?",
    titleReconnect: "Reconnect {{app}}?",
    unnamedApp: "An unnamed app",
    unverified: "Unverified app",
    verifiedDomain: "Verified domain: {{domain}}",
    signedInAs: "Signed in as",
    returnsHere: "Returns to this computer",
    returnsTo: "Returns to {{host}}",
    scopesLabel: "It asks to",
    scopeRead: "Read farm data",
    scopeReadLine: "Flocks, stock, entries and sales",
    scopeWrite: "Record daily entries",
    scopeSubmit: "Submit daily entries",
    scopeSubmitLine: "Puts the day's eggs in stock",
    scopeOperations: "Record farm operations",
    scopeOperationsLine: "Feed use, water use and inventory purchases",
    scopeExpenses: "Record expenses",
    scopeBlocked: "Not allowed for your role",
    scopeNew: "New",
    scopeHad: "Already allowed",
    chooseScopes: "Untick any permission you don't want to allow.",
    noSelection: "Nothing is ticked. Choose {{cancel}} to go back to the app without connecting it.",
    acts: "Acts as you, with only your access",
    roleSr: "Your role:",
    password: "Your current password",
    allow: "Allow",
    cancel: "Cancel",
    wrongPassword: "Wrong password. Nothing was connected.",
    tooManyAttempts: "Too many attempts. Wait a few minutes and try again.",
    failed: "Something went wrong, and nothing was connected. Try again.",
    undo: "Connections you allowed before keep their access until you choose Disconnect in Account › Connected apps.",
    details: "Details",
    detailsActs: "It acts as you, so it can never do more than you can.",
    detailsReadAll: "It can read farm data for every flock.",
    detailsReadSome: "It can read farm data only for the flocks assigned to you: {{flocks}}.",
    detailsWriteAll: "It can record for any flock.",
    detailsWriteSome: "It can record only for the flocks assigned to you: {{flocks}}.",
    detailsPurchases: "Inventory purchases are not tied to a flock: they add to the whole farm's inventory.",
    detailsAtOnce: "{{permissions}}: what it records counts at once, as it does in Cluckwork. An Admin or Manager corrects it in Cluckwork.",
    detailsName: "{{app}} chose its own name. Cluckwork does not check it, so allow it only if you just started connecting {{app}}.",
    detailsNameVerified: "Cluckwork fetched this app's details itself from {{url}}, so they come from whoever controls that address on {{domain}}. The name {{app}} is still the app's own choice, so allow it only if you just started connecting {{app}}.",
    detailsReturnHere: "Afterwards your browser goes back to {{host}}, an address on this computer.",
    detailsReturnTo: "Afterwards your browser goes to {{host}}.",
    detailsLoopbackVerified: "{{domain}} cannot vouch for which program on this computer receives it.",
    detailsScopes: "Reading covers flocks, stock, daily entries, customers, orders and payments.",
    notYou: "Not you? Sign out",
    refusedTitle: "Nothing to approve",
    offTitle: "Connected apps are off",
    offBody: "This farm doesn't allow connected apps. Ask an Owner.",
    refusedBody: "This request expired or isn't valid, so nothing was connected. Start again from the app.",
    refusedButton: "Go to Cluckwork",
    loading: "Loading the request…",
    leaving: "Going back to the app…",
  },
  account: {
    eyebrow: "Personal preferences",
    preferences: "Preferences",
    language: "Language",
    languageHint: "The language the interface is shown in, just for you.",
    // #1149 — only English ships with the app; another language downloads the
    // first time a device switches to it. Shown when that switch happens offline.
    languageNeedsConnection: "{{language}} is not on this device yet. Connect to the internet once to switch to it.",
    languageSavedReload: "{{language}} is saved for you, but this page could not load it. Select Reload to switch to it.",
    languageReload: "Reload",
    languageSaveFailed: "{{language}} could not be saved. Check your connection, then select Try again.",
    languageTryAgain: "Try again",
    // #444 — the pack unit YOUR Daily Entry steppers bump by. {{unit}} in the
    // farm-default option is the raw EggUnit code (DATA, e.g. "Tray"), matching
    // how the Products screen renders unit codes.
    stepperUnit: "Daily Entry counting unit",
    stepperUnitHint:
      "How much the Daily Entry +/− buttons count by, just for you — pick a pack "
      + "unit like Tray to count by the tray instead of the egg, or follow the farm default.",
    stepperUnitFarmDefaultOption: "Farm default ({{unit}})",
    stepperUnitSaveFailed: "Could not save — your counting unit was not changed.",

    // Task 25 (#182, B4) — the rest of AccountPage: the page heading, the
    // role line, and the self-service change-password surface (#165).
    heading: "Account",
    // {{role}} is the signed-in account's own role, passed through
    // enums.ts's roleLabel() by the component (Task 22 convention: role
    // display always goes through roleLabel(), e.g. "ReadOnly" ->
    // "Read-only") — so this stays a plain string placeholder here, not raw
    // union data. <strong> is the only JSX interleaved in this screen's
    // prose, hence the one <Trans> use.
    roleLine: "You are signed in with the <strong>{{role}}</strong> role.",
    changePasswordHeading: "Change password",
    changePasswordHint:
      "Changing your password signs you out everywhere else — this device "
      + "stays signed in.",
    currentPasswordLabel: "Current password",
    // {{min}} is MIN_LENGTH (AccountPage.tsx) — interpolated, not baked in,
    // so the label and the validation message below can never drift apart.
    newPasswordLabel: "New password (min {{min}} chars)",
    confirmPasswordLabel: "Confirm new password",
    changePasswordButton: "Change password",
    passwordMismatchError: "The new passwords don't match.",
    passwordTooShortError: "The new password must be at least {{min}} characters.",
    passwordChangedMessage: "Password changed. Any other devices have been signed out.",
    changePasswordPasskeyHint: "You will confirm with your passkey.",

    // #1277 — the Security section: the user's own two-factor authentication.
    securityHeading: "Security",
    twoFactorHeading: "Two-factor authentication",
    twoFactorHint: "Add a code from your authenticator app when you sign in.",
    twoFactorOn: "On",
    twoFactorOff: "Off",
    twoFactorOffHint: "You sign in with your password only.",
    setUpButton: "Set up",
    statusLoadFailed: "Your two-factor authentication could not be loaded.",
    statusRetry: "Try again",
    recoveryCodesHeading: "Recovery codes",
    recoveryCodesLeft_one: "{{count}} code left",
    recoveryCodesLeft_other: "{{count}} codes left",
    recoveryCodesCaption: "Each code works once if you cannot use your authenticator app.",
    recoveryCodesLow_one: "You have {{count}} recovery code left. Save a new set before you need it.",
    recoveryCodesLow_other: "You have {{count}} recovery codes left. Save a new set before you need it.",
    regenerateButton: "Regenerate",
    replaceHint: "New phone? Move Cluckwork to its authenticator app.",
    replaceButton: "Replace authenticator app",
    turnOffHint: "Remove the extra code at sign-in.",
    turnOffButton: "Turn off",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication:
    // the setup screen past the deadline, the deadline banner, and Turn off while required.
    ownerProtectHeading: "Protect your account",
    requiredBody: "Every Owner must use two-factor authentication. Set it up now to keep using Cluckwork. You need your password and an authenticator app on your phone.",
    requiredBodyWithPasskey: "Every Owner must set up a passkey or two-factor authentication. Set one up now to keep using Cluckwork.",
    ownerPasskeyHeading: "Passkey",
    ownerPasskeyHint: "Use your fingerprint, face or device PIN.",
    ownerSetUpPasskeyButton: "Set up a passkey",
    ownerAppHint: "Use codes from an authenticator app.",
    ownerSetUpAppButton: "Set up two-factor authentication",
    ownerEitherOptionCaption: "Either option meets the requirement. You can set up both.",
    requiredSignOut: "Sign out",
    deadlineBanner: "Every Owner must use two-factor authentication. Set it up by {{deadline}}.",
    deadlineBannerWithPasskey: "Every Owner must set up a passkey or two-factor authentication. Set it up by {{deadline}}.",
    turnOffRequired: "You cannot turn off your last factor. Set up a passkey first.",
    turnOffRequiredNoPasskey: "Every Owner must keep two-factor authentication on, so you can't turn it off.",
    turnOffRequiredPasskeysOff: "Passkeys cannot be used at this web address, so the authenticator app is the only second factor that works here and cannot be turned off.",
    turnOffHintWithPasskeys: "Your passkeys will still be available after you turn off two-factor authentication.",
    setUpTitle: "Set up two-factor authentication",
    setUpBody: "You add Cluckwork to an authenticator app on your phone, then confirm a code from it.",
    replaceTitle: "Replace your authenticator app?",
    replaceBody: "Your current authenticator app keeps working until you confirm a code from the new one.",
    regenerateTitle: "Regenerate recovery codes?",
    regenerateBody: "The new set replaces every code you saved before. Save the new codes after this step.",
    turnOffTitle: "Turn off two-factor authentication?",
    turnOffBody: "You will sign in with your password only. Your other devices and connected apps will need to sign in again.",
    turnOffBodyWithPasskeys: "Your passkeys will keep working, and you will no longer be asked for an authenticator code. Your other devices and connected apps will need to sign in again.",
    proofHintPassword: "Enter your password to confirm this change.",
    proofHint: "Enter your password and a code from your authenticator app, or a recovery code, to confirm this change.",
    continueButton: "Continue",
    flowEyebrow: "Account / Security",
    enrolHeading: "Set up two-factor authentication",
    replaceHeading: "Replace your authenticator app",
    scanHeading: "Add Cluckwork",
    scanHint: "Open your authenticator app and scan this QR code.",
    qrLabel: "QR code to add Cluckwork to your authenticator app",
    cannotScan: "Cannot scan the QR code?",
    keyHint: "In your authenticator app, add a set-up key for Cluckwork.",
    copyKeyButton: "Copy key",
    keyCopied: "Key copied.",
    openInAppLink: "Open in your authenticator app",
    confirmHeading: "Confirm a code",
    confirmHint: "Enter the code for Cluckwork in your authenticator app.",
    codeLabel: "Authenticator code",
    signOutWarning: "Your other devices and connected apps will need to sign in again.",
    confirmButton: "Confirm code",
    codeIncorrect: "That code did not work. Try the next code in your app.",
    codeIncorrectAttempts_one: "That code did not work. Try the next code in your app. {{count}} try left.",
    codeIncorrectAttempts_other: "That code did not work. Try the next code in your app. {{count}} tries left.",
    setUpExpired: "This set-up expired. Start again to get a new QR code.",
    setUpSessionChanged: "Your sign-in changed, so this set-up ended. Start again to get a new QR code.",
    setUpTooManyAttempts: "Too many wrong codes. Start again to get a new QR code.",
    startAgainButton: "Start again",
    codesHeading: "Save your recovery codes",
    codesOn: "Two-factor authentication is on.",
    codesReplaced: "These replace your previous codes. The old codes no longer work.",
    codesHint: "Use one if you cannot use your authenticator app. Each code works once. You cannot view these again.",
    codesListLabel: "Recovery codes",
    copyCodesButton: "Copy all codes",
    codesCopied: "Codes copied. Keep them somewhere safe.",
    copyFailed: "Could not copy. Select the text and copy it yourself.",
    downloadButton: "Download codes",
    codesDownloaded: "Download started. Check the file before you leave.",
    codesFileTitle: "Cluckwork recovery codes for {{email}}",
    codesLockedHint: "Save the codes, then tick the box to finish.",
    savedCheckbox: "I saved my recovery codes somewhere safe.",
    doneButton: "Done",
    codesDroppedNotice: "Your recovery codes were removed because the session changed in another tab. Use Regenerate on the Account screen for a new set.",
    replacedMessage: "Your new authenticator app is set up. The old one no longer works.",
    turnedOffMessage: "Two-factor authentication is off.",
    codesMissing: "Something went wrong, and no recovery codes arrived. Regenerate them to get a new set.",
    regenerateNotEnabled: "Two-factor authentication is not on for your account, so it has no recovery codes to replace.",
    // #1284 — the Security section's passkeys (#1283 "Account / Security A" and "Registration A").
    passkeysHeading: "Passkeys",
    passkeysHint: "Sign in with your fingerprint, face or device PIN.",
    passkeysOffHint: "Passkeys are off at this web address. You can remove a passkey, but not add one.",
    passkeysCount: "{{count}} of {{max}} passkeys",
    passkeysLimit: "You have {{max}} passkeys. Remove one before adding another.",
    passkeysMultiAddress: "A passkey works only at the web address where it was made.",
    passkeysEmpty: "No passkeys yet.",
    passkeysLoadFailed: "Your passkeys could not be loaded.",
    passkeyDefaultName: "Passkey",
    passkeyCreatedLabel: "Created",
    passkeySynced: "Synced to your other devices",
    addPasskeyButton: "Add passkey",
    renameButton: "Rename",
    removeButton: "Remove",
    addPasskeyTitle: "Add passkey",
    addPasskeyBody: "First, confirm it is you.",
    renamePasskeyTitle: "Rename passkey",
    renamePasskeyBody: "Choose a name you will recognise.",
    saveNameButton: "Save name",
    removePasskeyTitle: "Remove passkey?",
    removePasskeyBody: "You will no longer be able to use this passkey to sign in.",
    removePasskeyButton: "Remove passkey",
    passkeySessionWarning: "Other devices and connected apps must sign in again. This device stays signed in.",
    passkeyRemovedMessage: "Passkey removed. Other devices and connected apps must sign in again.",
    createPasskeyHeading: "Create passkey",
    createPasskeyHint: "Your phone or computer will ask you to confirm with your fingerprint, face or PIN.",
    passkeyNameLabel: "Passkey name",
    passkeyNameHint: "Choose a name you will recognise.",
    passkeyNameRequired: "Enter a name.",
    passkeyDeviceName: "Saved on your device as {{email}} ({{farm}}).",
    createPasskeyButton: "Create passkey",
    tryAgainButton: "Try again",
    passkeyWaiting: "Finish creating the passkey in your browser.",
    passkeyCancelled: "Passkey creation was cancelled. No passkey was added.",
    passkeyExists: "This device already has a passkey for your account.",
    passkeyFailed: "The passkey could not be created. Try again.",
    passkeyCreatedHeading: "Passkey created",
    passkeyReady: "{{name}} is ready to use.",
    passkeyReadyHint: "Your device checks your fingerprint, face or PIN when you use this passkey.",
    passkeyManageHint: "You can rename or remove it in Account / Security.",
    passkeyUnsupportedHeading: "Cannot create a passkey here",
    passkeyUnsupported: "This browser or device does not support passkeys.",
    passkeyUnsupportedHint: "Try a supported browser or another device.",
    backToSecurityButton: "Back to Security",
    // #1443 — Owner last-factor lock and one-passkey backup suggestion.
    passkeyLastFactor: "Cannot remove your last factor. Set up another passkey or the authenticator app first.",
    passkeyLastFactorOff:
      "Cannot remove your last factor here. Open Cluckwork at a web address where passkeys are on, or ask another Owner to remove your passkeys.",
    passkeyBackupSuggestion: "Add a second passkey or set up the authenticator app, so you have another way in.",
  },
  // #799 — Connected apps: the Account panel and the Owner's farm-wide page.
  connectedApps: {
    heading: "Connected apps",
    hint: "Apps you allowed to act as you. Each one can do only what you can.",
    count: "{{count}} connected apps can act as you.",
    count_one: "{{count}} connected app can act as you.",
    empty: "No apps are connected. An app you allow to act as you appears here.",
    nudge: "{{app}} has not been used for {{days}} days. Disconnect it if you no longer use it.",
    inUse: "In use",
    notUsedYet: "Not used yet",
    idle: "Not used for {{days}} days",
    can: "Can",
    connected: "Connected",
    lastUsed: "Last used",
    disconnect: "Disconnect",
    disconnectApp: "Disconnect {{app}}",
    disconnectPersonApp: "Disconnect {{app}} for {{person}}",
    confirmTitle: "Disconnect {{app}}?",
    confirmBody: "{{app}} stops working on its next request. To use it again, connect it again with your password.",
    confirmBodyOwner: "{{app}} stops working for {{person}} on its next request. {{person}} keeps their sign-in and can connect it again.",
    disconnected: "{{app}} is disconnected. It stops working on its next request.",
    failed: "{{app}} was not disconnected. Try again.",
    loadFailed: "Connected apps could not be loaded. Reload the page to try again.",
    farmEyebrow: "Farm-wide",
    farmHint: "Every app anyone on this farm has connected. Disconnecting one does less than disabling the person, who keeps their sign-in and can connect it again.",
    person: "Person",
    everyone: "Everyone",
    app: "App",
    connections: "{{count}} connections",
    connections_one: "{{count}} connection",
    people: "{{count}} people",
    people_one: "{{count}} person",
    farmCount: "{{connections}}, {{people}}",
    allowLabel: "Allow connected apps",
    allowHint: "Off: new connections are refused, and connected apps stop on their next request.",
    allowOn: "Connected apps are on.",
    allowOff: "Connected apps are off.",
    allowFailed: "Could not change it. Try again.",
    farmEmpty: "No one on this farm has connected an app.",
  },
  // Keyed by the API's stable validation codes (#45), which contain dots
  // (e.g. "Me.Language.Format"). With keySeparator:false (see init) these are
  // literal flat keys, not nested paths. Filled in Task 4.
  errors: {
    "Auth.OwnerCannotTurnOffTwoFactor": "Every Owner must keep a second factor on, so you can't turn this off.",
    "Auth.LastFactor": "Every Owner must keep a second factor on, so you can't remove your last passkey.",
    // #1280 — step-up and Owner refusals shared by the Users routes, and the
    // two-factor reset's own self-target refusal.
    "Identity.StepUpRequired": "Your confirmation is no longer valid. Confirm it's you again.",
    "Auth.Forbidden": "You do not have permission to do this.",
    "Users.CannotResetOwnTwoFactor": "You can't reset your own two-factor authentication. Ask another Owner.",
    // #1284 — the passkey routes' refusals (record 1282 "What a caller sees").
    "Passkeys.Off": "Passkeys are off at this web address.",
    "Passkeys.NotFound": "This passkey was not found. Reload the page.",
    "Auth.PasskeyRefused": "The passkey was not accepted. Try again.",
    "Auth.PasskeyLimitReached": "You have the most passkeys allowed. Remove one before adding another.",
    "Users.CannotRemoveOwnPasskeys": "You can't remove your own passkeys here. Remove them in Account / Security.",
    // #1284 — every 401 with this title reads it: a request with a step-up
    // grant, which the API layer never resends (refresh.ts isUnresendable),
    // and any request whose session really ended, before the sign-in screen.
    "Auth.CredentialsSuperseded": "Your sign-in changed, so this was not done. Try again, or sign in again if you are asked to.",
    "Me.Language.Format": "Language must be a 2–8 letter code, for example 'en'.",
    // #612 — the distinct 422 a restricted plain Worker gets when their
    // assigned flocks fall short but the farm's full stock would have
    // covered the sale. Generic on purpose: no grade, quantity, flock, or
    // farm-wide stock fact — only that an Owner can opt the farm in.
    "EggLot.AssignedFlocksInsufficientStock":
      "Your assigned flocks do not have enough stock for this sale. An owner "
      + "can enable selling from other flocks in Farm settings.",
    // #721 — the two discount-reason refusals a seller can actually reach.
    // Both are races: the dialog asked (or did not ask) against the lines as
    // they stood when the page last read them, and another user changed a
    // price in between. The other three codes are unreachable behind the
    // dialog and the validator, so they keep the server's own English.
    "SalesOrder.DiscountReasonRequired":
      "A line on this order is now priced below list. Reload the order and "
      + "confirm again — it needs a discount reason.",
    "SalesOrder.DiscountReasonNotApplicable":
      "No line on this order is below list any more, so it takes no discount "
      + "reason. Reload the order and confirm again.",
    // #727 — the two ceiling refusals. Neither carries a number: parseError()
    // passes no interpolation values, and the Sales screen states the percent
    // itself from the account payload before the POST is ever sent. Reaching
    // these means the client's hint was stale, so they say what to do rather
    // than repeat a figure the screen may have wrong.
    "SalesOrder.DiscountCeilingExceeded":
      "A line on this order is discounted more than this farm allows. An owner "
      + "or manager can confirm it. Only an owner can change Maximum discount in Farm settings.",
    // Deliberately states no percent, and deliberately states no CAUSE. Two
    // different lines reach this: one predating recorded list prices, and one
    // with a recorded list price of zero sold below it, where the percent is a
    // division by zero. It said "predates recorded list prices" until the
    // second case was added, which made it false for that line. The seller's
    // remedy is the same either way, so the text names the consequence.
    "SalesOrder.DiscountNotMeasurable":
      "A line on this order has a discount that cannot be measured against the "
      + "maximum. An owner or manager must confirm it.",
  },
  // Shared navigation chrome (Task 7, #182) — the FIRST screen-externalization
  // batch (B1). `nav` is in TRANSLATED_NAMESPACES — es/tl are machine-drafted
  // (#182), pending native review. `navGroups()`/`tabEntries()`
  // (routes/nav.tsx) are PURE FUNCTIONS and cannot call useTranslation, so they
  // carry a typed `labelKey` into this namespace instead of English text; the
  // render sites (AppLayout, BottomNav) translate it. The same labelKeys feed
  // the sidebar, the bottom tab bar, and the More sheet — one source.
  nav: {
    // Section headings (NavGroup.labelKey).
    groupOverview: "Overview",
    groupProduction: "Production",
    groupSalesStock: "Sales & stock",
    groupInsights: "Insights",
    groupSetup: "Setup",
    groupYou: "You",
    groupHelp: "Help",

    // Destination labels (NavEntry.labelKey).
    dashboard: "Dashboard",
    dailyEntry: "Daily entry",
    flocks: "Flocks",
    feed: "Feed",
    water: "Water",
    inventory: "Inventory",
    stock: "Stock",
    customers: "Customers",
    sales: "Sales",
    history: "History",
    reports: "Reports",
    expenses: "Expenses",
    farmSettings: "Farm settings",
    grades: "Grades",
    products: "Products",
    users: "Users",
    connectedApps: "Connected apps",
    audit: "Audit",
    export: "Export",
    account: "Account",
    // Distinct from `groupHelp` above: this is the "Help" DESTINATION's own
    // labelKey, just like every other entry pairs with its group's `group*`
    // heading key (e.g. `groupSetup`/farmSettings). The rendered text happens
    // to coincide with the group heading, but the two keys are independent.
    help: "Help",

    // AppLayout chrome.
    skipToContent: "Skip to main content",
    primaryNavAriaLabel: "Primary",
    signOut: "Sign out",
    // #936 — the More-menu recovery action for a deferred update prompt
    // (AppLayout.tsx sidebar footer, BottomNav.tsx's More sheet). Visible
    // only while updateStore.ts reports one waiting; reopens the same
    // overlay UpdatePrompt.tsx renders.
    updateAvailableAction: "Update available",
    // {{version}} is a bare semver string (e.g. "0.0.2"), never itself
    // translated — only the surrounding "v" template varies by locale in
    // principle, though every catalog currently agrees on it (#458).
    versionLabel: "v{{version}}",
    farmLoadFailedNeverLoaded:
      "Could not load this farm's settings, so dates follow this device rather than the farm.",
    farmLoadFailedStale:
      "Could not re-read this farm's settings, so what you see here may be out of date.",
    tryAgain: "Try again",
    // Composed with the per-page title (the active nav entry's translated
    // label) to build document.title, e.g. "Dashboard — Cluckwork". The brand
    // word stays as-is, matching FarmBrand's own hardcoded "Cluckwork" fallback.
    titleSuffix: " — Cluckwork",

    // BottomNav chrome.
    tabBarAriaLabel: "Sections",
    moreButton: "More",
    menuTitle: "Menu",
    allSectionsAriaLabel: "All sections",
  },
  // Shared primitives (Task 8, #182, batch B1) — Dialog's close button reuses
  // `common.close` (no new key needed); these two components have genuinely
  // new copy of their own. Both namespaces are in TRANSLATED_NAMESPACES — es/tl
  // are machine-drafted (#182), pending native review, same treatment as
  // `nav` above.
  numberField: {
    // Interpolated with the caller-supplied field name (e.g. "total eggs"),
    // which is domain text passed in via NumberField's `label` prop, not
    // translated here.
    increaseLabel: "Increase {{label}}",
    decreaseLabel: "Decrease {{label}}",
    // #444 — used instead of the plain pair when the stepper counts by a pack
    // unit, so the announced name carries the amount the visible "+30" shows.
    increaseByLabel: "Increase {{label}} by {{step}}",
    decreaseByLabel: "Decrease {{label}} by {{step}}",
  },
  errorBoundary: {
    title: "Something went wrong",
    screenBody:
      "This screen ran into a problem and couldn’t finish loading. Anything you’d already saved is safe, but anything you were still typing here may need to be entered again. The rest of the app still works.",
    appBody:
      "The app ran into a problem and couldn’t finish loading. Reloading usually clears it.",
    reload: "Reload",
    backToDashboard: "Back to the dashboard",
    detailsSummary: "Error details",
  },
  // The last three shared components (Task 9, #182, batch B1). Cancel reuses
  // common.cancel (see useConfirm below) rather than duplicating it here.
  // Both namespaces are in TRANSLATED_NAMESPACES, same treatment as
  // `nav`/`numberField`/`errorBoundary` above: es/tl are machine-drafted
  // (#182), pending native review.
  themeToggle: {
    switchToLightMode: "Switch to light mode",
    switchToNightMode: "Switch to night mode",
    light: "Light",
    night: "Night",
  },
  useConfirm: {
    reasonLabel: "Reason *",
    reasonRequired: "A reason is required.",
  },
  // The service-worker "update ready" banner (UpdatePrompt.tsx, src/pwa) — named
  // for the directory rather than the component, since it's the one place PWA
  // chrome lives today.
  pwa: {
    updateAvailable: "A new version of Cluckwork is ready.",
    // {{current}}/{{available}} are bare semver strings (e.g. "0.1.2"),
    // never themselves translated — only shown once the two genuinely
    // differ (appVersion.ts), so this never renders identical numbers.
    versionChange: "v{{current}} → v{{available}}",
    reload: "Reload",
    reloading: "Reloading…",
    later: "Later",
  },
  // #512 — the shared named-entity picker (flocks and customers). Only the
  // picker-OWNED strings live here; the label and any page-specific
  // unavailable explanation stay in the page's namespace (picker-ui.md).
  namedEntityPicker: {
    loadMore: "Load more",
    loading: "Loading…",
    noResults: "No matches found",
    clear: "Clear",
    // #512 T038 — the picker-owned unavailable explanation: a page-named
    // identity its exact read (GET) could not resolve. The picker renders
    // this beside the label + Retry; pages never show a raw ID for it.
    unavailableExplanation: "This record is no longer available.",
    // #512 US3 — recovery and state announcements (picker-ui.md). The
    // unavailable EXPLANATION stays page-specific; these are the picker-owned
    // labels and live-region announcements.
    retry: "Retry",
    unavailable: "Unavailable",
    searchFailed: "Search failed",
    loadMoreFailed: "Load more failed",
    results: "{{count}} results",
    // #826 — MUI Autocomplete's own aria-labels for its clear/close/open
    // affordances. The picker disables those icons (its own Clear button and
    // Retry cover the same ground), so these rarely paint, but the strings
    // must still resolve through t() rather than leak Autocomplete's English
    // defaults if a future change re-enables them.
    close: "Close",
    open: "Open",
  },
  // The post-login splash (#179) — shown once per sign-in when the farm has a
  // banner set, before the authenticated shell.
  splash: {
    continue: "Continue",
    bannerAlt: "{{farmName}} banner",
  },
  // Sales pilot (Task 7, #182) — the worked pattern for the full sweep.
  sales: {
    draftOrderHeading: "Draft order",
    orderHeading: "Order",
    intro: "Build orders, allocate stock, settle balances, and retain the commercial record.",
    orderContext: "Order context",
    listValue: "List value",
    listValueIncomplete: "Full list value unavailable: one or more lines have no comparable list price.",
    draftActions: "Draft actions",

    manifestHeading: "Order manifest",
    settlementHeading: "Settlement",
    stockCommitment: "Stock commitment",

    // Headings
    title: "Sales",
    loading: "Loading…",
    payments: "Payments",
    ordersHeading: "Orders",

    // Buttons
    newOrder: "New order",
    newDraftOrder: "New draft order",
    save: "save",
    cancelEdit: "cancel",
    reloadLine: "reload line",
    editConflict: "This line changed since you started editing. Your inputs are kept. Reload the line to use the latest values before saving.",
    edit: "edit",
    remove: "remove",
    addLine: "Add line",
    confirmOrderButton: "Confirm order (allocates stock)",
    cancelDraft: "Cancel draft",
    // Intentional screen-specific lowercase variant, distinct from
    // common.close ("Close") — matches this page's lowercase link-styled
    // buttons (edit/remove/open/load more, above/below). Not a dup: same
    // meaning, different case, so it stays here rather than merging (#182).
    close: "close",
    voidPaymentButton: "void",
    recordPayment: "Record payment",
    voidOrderButton: "Void order (returns stock)",
    open: "open",
    loadMore: "load more",

    // Form labels
    customer: "Customer",
    date: "Date",
    product: "Product",
    perLabel: "Per",
    quantity: "Quantity",
    // #445 — the add-line quantity is a count of SELLING UNITS, not eggs, and
    // users were typing the egg total (60 eggs → 60 trays sold). Three
    // reinforcing surfaces: the unit in the quantity label, a live "= N eggs"
    // preview while typing, and the unit size on the product option itself.
    quantityWithUnit: "Quantity ({{unit}})",
    // A packed unit CAN legitimately be defined as 1 egg/unit (only
    // Individual is pinned server-side), so the singular forms are reachable:
    // i18next routes count 1 to _one and falls back to the base otherwise.
    equalsEggs: "= {{count}} eggs",
    equalsEggs_one: "= {{count}} egg",
    productOptionWithUnit: "{{name}} ({{count}} eggs/{{unit}})",
    productOptionWithUnit_one: "{{name}} ({{count}} egg/{{unit}})",
    unitPriceWithCurrency: "Unit price ({{code}})",
    method: "Method",
    referenceOptional: "Reference (optional)",
    noteOptional: "Note (optional)",
    amountWithCurrency: "Amount ({{code}})",
    status: "Status",

    // Table headers (shared across the items / payments / orders tables)
    qty: "Qty",
    eggs: "Eggs",
    listPrice: "List price",
    unitPrice: "Unit price",
    discount: "Discount",
    aboveList: "Above list",
    atListShort: "At list",
    // #723 — the row's text marker. Colour alone fails greyscale and fails a
    // colour-blind reader, so the tint never travels without this chip.
    // Ends in `Badge`, so badgeCase.test.ts holds it to a capital first letter
    // in all three locales the day it lands.
    belowListBadge: "Below list",
    // #727 — the same treatment one step further out: a line discounted past
    // what this caller may give away. Ends in `Badge`, so badgeCase.test.ts
    // holds it to a capital first letter in all three locales.
    overMaximumBadge: "Over maximum",
    // #723 — the order's give-away, above the order total. The minus sign is
    // U+2212 MINUS SIGN, not a hyphen: it is a quantity, not a word break.
    discountTotal: "Discount: −{{amount}} · {{percent}}% of list",
    // A zero list price is legal (Product.cs:38 rejects only negatives), so the
    // denominator can be zero with comparable lines present. Same amount-only
    // fallback #720 already ships for the line-level hint.
    discountTotalNoPct: "Discount: −{{amount}} off list",
    // Rendered beside the figure when some line has no list price, so a partial
    // measurement never presents as a whole-order one.
    discountPartialNote: "part of this order has no list price",
    discountPartialOnly: "No discount on the lines that can be measured — part of this order has no list price.",
    discountUnknownOrder: "No list price on any line — this order's discount cannot be worked out.",
    // #773 — the other answer, for an order EVERY line of which predates
    // list-price capture. One line that genuinely had no comparable price
    // makes this sentence false of the order, so orderListPriceBasis needs
    // all of them.
    discountUnrecordedOrder: "No list price was recorded on any line — this order predates list-price capture, so its discount cannot be worked out.",
    discountPartlyUnrecordedOrder: "Some lines have no recorded list price and the rest had none to compare against — this order's discount cannot be worked out.",
    // #724 — the Orders-table cell. Percent LEADS the amount: a reviewer
    // scanning a month of orders is reading for outliers, and only the
    // percentage makes an outlier visible without arithmetic.
    discountBadge: "{{percent}}% · {{amount}}",
    discountBadgeNoPct: "{{amount}} off list",
    // #721 — the confirm dialog keeps its title and its FIFO prose and gains
    // these: the person confirming sees what they are giving away before they
    // justify it. Amount and percent match the order's own discount line.
    discountReasonHeadline: "This order is {{amount}} below list price, {{percent}}% of the order, across {{below}} of {{total}} lines.",
    discountReasonHeadlineNoPct: "This order is {{amount}} below list price, across {{below}} of {{total}} lines.",
    // One row per below-list line, in the breakdown box under the headline.
    discountReasonLine: "{{percent}}% · {{amount}}",
    discountReasonLineNoPct: "{{amount}} off list",
    // The trailing " *" is folded into the label, matching the rest of the app.
    discountReasonLabel: "Discount reason *",
    discountReasonRequired: "Choose a discount reason.",
    discountReasonNoteLabel: "Note (required for Other)",
    discountReasonNoteRequired: "Describe the reason.",
    // The stored reason, on the confirmed order and in the Orders list.
    discountReasonSummary: "Discount reason: {{reason}}",
    discountReasonSummaryWithNote: "Discount reason: {{reason}} ({{note}})",
    // #720 — live hints under the add-line price field, mirroring the amount
    // the line will snapshot as ListUnitPriceMinorUnits if submitted now.
    listPriceHintBelow: "{{amount}} below list ({{percent}}%)",
    listPriceHintAbove: "{{amount}} above list ({{percent}}%)",
    // A zero list price is a legal product price (Product.cs rejects only
    // negatives) — dividing by it for a percent would be a NaN/Infinity, so
    // this variant carries the amount only.
    listPriceHintAboveNoPct: "{{amount}} above list",
    // A negative typed price (min={0} is a validation constraint, not an
    // input filter) can reach the below branch against a zero list price —
    // same NaN/Infinity hazard, same amount-only fallback.
    listPriceHintBelowNoPct: "{{amount}} below list",
    lineTotal: "Line total",
    reference: "Reference",
    amount: "Amount",
    total: "Total",
    // #769 — the Orders-list column. `outstanding` is the LABEL of that column;
    // the Help prose and the glossary entry must use this same word (per-locale
    // label pairing, #688).
    outstanding: "Outstanding",
    // Ends in `Badge`, so badgeCase.test.ts holds it to a capital first letter
    // in all three locales. No amount beside it on purpose: nothing is owed, and
    // a "0.00" there invites reading it as a debt.
    settledBadge: "Settled",
    // The muted note beside a part-paid amount — same idiom as
    // discountPartialNote, and the reason the amount alone is not ambiguous.
    partlyPaidNote: "part of this order is paid",

    // aria-labels
    editQuantityAriaLabel: "Edit quantity",
    editUnitPriceAriaLabel: "Edit unit price",

    // Status-filter options. The Draft/Confirmed/Cancelled/Voided labels are
    // rendered from the shared `enums:status` family via statusLabel() (#182) —
    // no local duplicate here. `allOption` is filter-only chrome ("no status
    // filter"), which has no enums equivalent, so it stays in this namespace.
    allOption: "All",
    // #769 — a control of its own, not a value in the status dropdown. Payment
    // state and order state are orthogonal: you ask for Confirmed AND unpaid.
    unpaidOnlyFilter: "Unpaid only",

    // Unit picker (the sale unit, e.g. "3 Dozen") — text equals the enum value.
    unitEgg: "Egg",
    unitDozen: "Dozen",
    unitFlat: "Flat",
    unitTray: "Tray",
    unitCarton: "Carton",
    unitCase: "Case",

    // Payment-method picker — text equals the enum value.
    methodCash: "Cash",
    methodCheck: "Check",
    methodCard: "Card",
    methodBankTransfer: "BankTransfer",
    methodMobilePayment: "MobilePayment",
    methodOther: "Other",

    // Misc UI text
    addCustomerFirst: "Add a customer first (Customers page), then create an order.",
    // #512 (T039) — the new-order CustomerPicker trigger's placeholder while
    // no customer is committed yet (the dialog is gated on customers.length,
    // so this only shows before the first-customer default's controlled
    // generation lands, or after a clear).
    pickCustomerOption: "— pick a customer —",
    // #512 US4 (T048/T052) — an order row's own customerName came back null
    // (the customer left the caller's tenant scope between reads). Never a
    // raw id or a substituted catalog match.
    rowCustomerUnavailable: "This customer is no longer available.",
    // #512 US5 (T057, FR-049) — a well-formed `customerId` in the URL whose
    // exact read failed (missing or inaccessible). Never a raw id, never
    // rewritten to All; the picker's own Retry/Clear recover it.
    filterCustomerUnavailable: "This customer is no longer available.",
    // #612 — persistent and generic on purpose: never names a flock, grade,
    // or quantity, since a restricted Worker cannot see farm-wide stock. This
    // notice only shows when AllFarmFlocks is on for a restricted Worker, so
    // it must say their confirmations draw from OUTSIDE their assigned
    // flocks now — the opposite of "still limited to" them.
    farmWideAllocationNotice:
      "This farm setting allows your sale confirmations to draw stock from "
      + "outside your assigned flocks.",
    // #727 — persistent whenever a ceiling binds THIS caller, so the limit is
    // known before a price is typed rather than discovered as a refusal.
    discountCeilingNotice:
      "This farm limits you to {{percent}}% off list on any one line. An owner "
      + "or manager can confirm an order that goes over it.",
    // Shown beside the disabled Confirm button, so the button and the reason
    // it will not work are read together.
    discountCeilingWarning: "A line on this order looks discounted more than {{percent}}%. Confirming "
      + "checks the current limit: if it is over, only an owner or manager can confirm it.",
    noOrdersMatch: "No orders match.",
    noOrdersMessage: "No orders yet.",
    voidingNeedsAdmin: "Voiding needs an admin.",
    voidReasonLabel: "Void reason: {{reason}}",
    orderTotal: "Total: {{amount}}",
    perUnit: "per {{unit}}",
    eggsCount: "({{count}} eggs)",
    // Interleaves JSX (<strong> around "outstanding …") — rendered via <Trans>.
    paymentsSummary: "Paid {{paid}} — <strong>outstanding {{outstanding}}</strong>",

    // Inline validation messages
    enterValidAmount: "Enter a valid amount.",
    noDecimalPlaces: "This currency has no decimal places.",
    atMostDecimals: "At most {{count}} decimal places for this currency.",
    enterAmountGreaterThanZero: "Enter an amount greater than zero.",
    invalidUnitPrice: "Invalid unit price.",
    // #398 — sales quantities are whole selling units; the add-line and
    // edit-line quantity controls reject a fractional value before sending,
    // rather than letting the server's JSON binding fail.
    quantityMustBeWholeNumber: "Quantity must be a whole number.",
    loadSalesDataFailed: "Could not load sales data. Is the API up?",
    loadOrdersFailed: "Could not load orders.",
    loadPaymentsFailed: "Could not load this order's payments.",

    // Confirm / askReason dialogs (title / body / confirmLabel)
    confirmOrderTitle: "Confirm this order?",
    confirmOrderBody:
      "Stock is allocated from inventory, oldest lots first (FIFO). " +
      "A mistaken confirm can be undone with Void, which returns the stock.",
    confirmOrderConfirmLabel: "Confirm order",
    cancelDraftTitle: "Cancel this draft?",
    cancelDraftBody: "The order becomes cancelled and can no longer be edited or confirmed.",
    voidPaymentTitle: "Void this payment?",
    voidPaymentBody: "The order's outstanding amount grows back by the payment's value.",
    voidPaymentConfirmLabel: "Void payment",
    voidOrderTitle: "Void this confirmed order?",
    voidOrderBody: "The allocated stock returns to the exact egg lots it came from.",
    voidOrderConfirmLabel: "Void order",

    // Templated success messages
    orderConfirmed: "Order {{ref}} confirmed — stock allocated (FIFO).",
    draftOrderCancelled: "Draft order cancelled.",
    paymentRecorded: "Payment recorded.",
    paymentVoided: "Payment voided — the outstanding amount grew back.",
    orderVoided: "Order {{ref}} voided — stock returned to inventory.",
    // #987 — the phone list. Chips stand in for the filter bar, rows carry
    // two lines, and Details holds what neither line has room for.
    ordersCaption: "Newest first",
    allStatusesChip: "All statuses",
    allCustomersChip: "All customers",
    filtersTitle: "Filters",
    filtersDoneButton: "Done",
    // Line 2 has no room for the desktop cell's percent-and-amount pair; the
    // amount stays in the Details dialog.
    discountShort: "{{percent}}% off",
    dueShort: "{{amount}} due",
    linesHeader: "Lines",
    noteHeader: "Note",
    voidReasonHeader: "Void reason",
    orderDetailsDialogTitle: "{{reference}} · {{customer}}",
    paymentDetailsDialogTitle: "{{date}} · {{method}}",
    paymentRecordedStatus: "Recorded",
  },
  // Daily entry capture screen (Task 11, #182, batch B2). `dailyEntry` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa above: es/tl are machine-drafted (#182),
  // pending native review. The one closed-vocabulary display on this screen
  // (the entry-locked banner's status word) goes through the `enums`
  // `statusLabel` helper, not a key here — see routes/dailyEntry/EntryBanners.tsx.
  dailyEntry: {
    title: "Count and grade today's eggs",

    // Imperative messages (event handlers / promise callbacks — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadFlocksGradesFailed: "Could not load flocks/grades. Is the API up?",
    deepLinkUnavailable:
      "This edit link points at a flock or date that is no longer available — using the usual defaults instead.",

    // "Editing draft" badge — a bespoke StatusBadge label, not an enum display.
    editingDraftBadge: "Editing draft",

    // Flock + date context row
    flockLabel: "Flock",
    noFlocksYetOption: "— no flocks yet —",
    // #512 — the FlockPicker's closed-state trigger before a default lands.
    selectFlockOption: "Select a flock",
    depletedFlockSuffix: " — depleted, backfill only",
    dateLabel: "Date",
    newFlockButton: "+ new flock",

    // New-flock dialog (F131)
    newFlockDialogTitle: "New flock",
    nameLabel: "Name",
    breedLabel: "Breed",
    placedLabel: "Placed",
    birdsLabel: "Birds",
    createFlockButton: "Create flock",

    // Locked-day / prefill-failure banners. `status` is interpolated with the
    // ALREADY-LABELLED (statusLabel), lowercased value — never the raw wire
    // status.
    entryLockedBanner:
      "This day is already {{status}} — its egg lots exist. "
      + "Corrections are made from History (admins: adjust or void).",
    prefillFailedBanner:
      "Could not check whether this day already has an entry — saving is "
      + "blocked so existing data isn't overwritten.",

    // Step headings (F134's two-step layout)
    stepLabel: "Step {{n}}",
    stepOfTotal: "of 2:",
    eggCountsHeading: "Egg counts",
    gradingHeading: "Grading",
    // #830 — the "Counted N" section-head caption (mockup: daily-entry.html),
    // the grading pane's gradesSum read the other way from GradingChip's own
    // count-DOWN wording.
    gradedCountCaption: "Counted {{graded}}",
    collectionHeading: "1 · Count the collection",
    collectionCaption: "Collection and set-aside counts",
    gradingWorkbenchHeading: "2 · Grade the sellable eggs",
    gradingTargetCaption: "Target {{target}}",

    // #830 — the attention line under the title (mockup: daily-entry.html
    // `.attn`). i18next selects the plural form on {{count}} (same pattern
    // Dashboard's `todayInCount` uses, PR #883 round 1).
    attentionHeading_one: "{{count}} thing.",
    attentionHeading_other: "{{count}} things.",
    attentionDraftItem: "Draft not submitted",
    // Read-only projection of the flock's bird ledger after today's mortality
    // count applies on submit — not a write, and not the write's own guard.
    // {{count}} drives no plural form here (i18next reserves it for that,
    // typed `number`); {{flockCountAfter}} is the farm-locale-formatted figure.
    attentionMortalityItem: "Mortality {{count}} recorded, flock count will drop to {{flockCountAfter}} on submit",

    // #830 — the grade row's own group name (the F134 drag/drop target,
    // `role="group"`), distinct from the field's own "Grade A" label: an
    // identical name on both would read as two controls sharing one label to
    // a screen-reader user navigating by name.
    gradeRowLabel: "{{grade}} row",

    // Count field labels — reused lowercased (see g.name.toLowerCase() for
    // grades, same pattern) as NumberField's aria-label `label` prop, so there
    // is no separate lowercase key to keep in sync.
    totalEggsLabel: "Total eggs",
    crackedLabel: "Cracked",
    dirtyLabel: "Dirty",
    discardedLabel: "Discarded",
    mortalityLabel: "Mortality",
    totalEggsCaption: "All eggs collected today",
    mortalityEventCaption: "Flock event · birds",

    // Reconciliation readouts (counts pane)
    countsExceedTotalMessage:
      "Cracked + dirty + discarded ({{losses}}) exceed total eggs ({{total}}).",
    sellableLabel: "Sellable",
    sellableFormula: "{{total}} − {{cracked}} − {{dirty}} − {{discarded}}",
    collectionTotalsLabel: "Collection totals",
    gradingTotalsLabel: "Grading totals",
    setAsideLabel: "Set aside",
    sellableTargetLabel: "Sellable target",
    gradedLabel: "Graded",
    stillToGradeLabel: "Still to grade",
    gradingProgress: "{{graded}} of {{target}}",
    deactivatedGradeSuffix: " (deactivated)",

    // F134 remainder-assignment gesture (grading pane)
    takeRemainderAriaLabel: "Put all {{count}} remaining in {{grade}}",
    takeRemainderButton: "+{{count}}",
    armAriaLabel: "Choose a grade for the remaining {{count}}",
    disarmAriaLabel: "Cancel choosing a grade",
    armButton: "put all in…",
    disarmButton: "pick a grade…",

    // The `grading` derived object's copy (chip + pinned footer)
    fixCountsFirst: "Fix the counts first",
    fixCountsShort: "fix the counts",
    overSellableCount: "over the sellable count",
    overShort: "over",
    gradedDayAddsUp: "graded — the day adds up",
    allGradedShort: "all graded",
    leftToGrade: "left to grade",
    leftShort: "left",

    // Pinned footer (phone-only summary + saves)
    countsExceedFooterMessage: "Losses exceed the total — fix the counts",
    // #444 — shown only when a pack unit is in force. {{unit}} is the raw
    // EggUnit code (DATA, e.g. "Tray"), same as everywhere unit codes render.
    // #446 — the day-support strip; count routes through i18next plurals.
    daySupportFeed: "Feed: {{count}} records (est. {{cost}})",
    daySupportFeed_one: "Feed: {{count}} record (est. {{cost}})",
    // Cost dropped when the day's rows span currencies — never a blended sum.
    daySupportFeedNoCost: "Feed: {{count}} records",
    daySupportFeedNoCost_one: "Feed: {{count}} record",
    daySupportFeedNone: "Feed: 0 records",
    daySupportWater: "Water: {{count}} records",
    daySupportWater_one: "Water: {{count}} record",
    daySupportWaterNone: "Water: 0 records",
    stepperUnitCaption: "Counting by {{unit}} — each tap of − / + moves {{count}} eggs. Typing still enters exact numbers.",
    sellableWord: "sellable",
    saveDraftButton: "Save draft",
    // #830 (owner's screenshot review) — renamed from "Save & submit (creates
    // egg lots)" per the confirmed mockup; the parenthetical wrapped to three
    // lines inside the pill at 390 (the #740 shape). The "creates egg lots"
    // detail lives in confirmSubmitBody below, which the user still meets
    // before the write lands.
    submitButton: "Submit day",

    // Submit confirmation dialog (one-way action, #59)
    confirmSubmitTitle: "Submit this day?",
    confirmSubmitBody:
      "Egg lots are created and the entry can no longer be edited. "
      + "Corrections after this need a manager adjustment.",
    confirmSubmitLabel: "Submit day",

    // Save-result messages
    submittedMessage: "Submitted — {{count}} egg lot(s) created.",
    draftSavedMessage: "Draft saved.",
  },
  // Landing page — today's per-flock production, stock by grade, and recent
  // sales (Task 12, #182, batch B2). `dashboard` is in TRANSLATED_NAMESPACES,
  // same treatment as nav/numberField/errorBoundary/themeToggle/useConfirm/
  // pwa/dailyEntry above: es/tl are machine-drafted (#182), pending native
  // review. The two status pills on this screen (today's per-flock entry
  // status, and each recent order's status) go through the `enums`
  // `statusLabel` helper, not a key here — see dashboard/TodayRow.tsx and
  // dashboard/SalesPanel.tsx. Wiring the
  // per-flock entry pill is an INTENTIONAL harmonization, not
  // text-preserving: a ManagerAdjusted entry
  // used to render raw ("ManagerAdjusted") and now reads "Adjusted", matching
  // HistoryPage's own bespoke badge for the same state (see the `enums`
  // header comment below).
  dashboard: {
    morningHeading: "Good morning. Here’s the farm.",
    morningBrief: "Morning brief",
    farmTime: "{{time}} farm time",
    allHousesRecorded: "Every house has an entry today.",
    collectionTitle: "Morning collection",
    collectedToday: "Collected today",
    availableStockTitle: "Available stock",
    recentOrdersTitle: "Recent orders",
    layRateTitle: "Lay rate",
    // #916 — the Lay rate card's flock scope. `flockScopeLabel` is the
    // selector's eyebrow; `allFlocksOption` sits above the picker's list.
    flockScopeLabel: "Flock",
    allFlocksOption: "All flocks",
    // The picker dialog itself — #916 review: the shared NamedEntityPicker
    // engine owns its own search/results/loading/error strings now (the
    // `namedEntityPicker` catalog), so only the dialog's own title and
    // search-field label stay here.
    chooseFlockTitle: "Choose flock",
    searchAccessibleFlocksLabel: "Search accessible flocks",
    // Shown instead of the selector when the flock list failed to load.
    flockListUnavailableMessage: "Could not load the flock list.",
    // The card's own scope-and-range caption, under the selector: "{scope} ·
    // {date range}" — {{scope}} is either `accessibleFlocksCount` or the
    // chosen flock's own name, pre-formatted by the caller (#650).
    accessibleFlocksCount_one: "{{count}} accessible flock",
    accessibleFlocksCount_other: "{{count}} accessible flocks",
    // #918 — Codex review: `listFlocks` caps at MAX_PAGE, so a farm past that
    // cap reads as exactly this count when it is really more. Never plural
    // forms — the cap is always well past 1.
    accessibleFlocksCountAtLeast: "{{count}}+ accessible flocks",
    layRateContext: "{{scope}} · {{from}}–{{to}}",
    // The strip's key (DayStrip's own three-item legend).
    legendComplete: "Complete",
    legendPartial: "Partial",
    legendNoEntry: "No entry",
    gradeColumn: "Grade",
    countColumn: "Count",
    shareColumn: "Share",

    title: "Dashboard",

    // Imperative message (promise callback — see CONTRIBUTING-i18n.md's
    // imperative i18n.t() pattern): every parallel fetch failed.
    loadFailed: "Could not load dashboard. Is the API up?",
    // Shared across all panels — each degrades independently on its own
    // failed fetch.
    panelLoadError: "Could not load.",

    // Capture status (#654): one tile per active flock, no-entry tiles first,
    // at most 12 with a link carrying the rest. A flock with no entry yet — a
    // bespoke warn badge, not a StatusBadge — is the loudest thing on the
    // screen and links straight to Daily entry for that flock and day.
    todayPanelTitle: "Today",
    // "3 of 4 houses in" — the section-head caption (DIRECTION.md, #829).
    // i18next selects the plural form on {{count}} (CodeRabbit, PR #883
    // round 1: the single-key version rendered "1 of 1 houses in"); the same
    // value renders in the string, so `count` is both the selector and the
    // figure.
    todayInCount_one: "{{in}} of {{count}} house in",
    todayInCount_other: "{{in}} of {{count}} houses in",
    // The house list stopped at the drain's ceiling, so the farm has more
    // houses than this panel has read. Never plural forms — the ceiling is
    // always well past 1.
    todayInCountAtLeast: "{{in}} of at least {{count}} houses in",
    noFlocksMessage: "No flocks yet — create one on the Daily entry page.",
    noEntryBadge: "Not recorded",
    // Fixed text beside the numeral, not a sentence the total is
    // interpolated into (owner's read of the #883 screenshots, 2026-09-16,
    // amending D3.3's "{{total}} eggs today"). The figure renders separately,
    // in its own numeral element.
    todaySoFarLabel: "Today so far",
    // Owner amendment on #864 (2026-09-16): a reference under the running
    // total, sourced from the 14-day strip's own last (yesterday) slot —
    // never a second fetch, and only rendered when that day is complete.
    yesterdayByClose: "Yesterday by close: {{total}}",
    recordAction: "Record",
    recordHouseAction: "Record {{flock}}",
    // Ruled-text row action for a Draft entry — one already started, not
    // finished. Missing (`recordHouseAction`) and Draft are the only two
    // entry states that carry a row action; a submitted/locked/voided entry
    // has none, only its name links through.
    continueHouseAction: "Continue {{flock}}",
    // The entry state with its time (DIRECTION.md line 6, #883 round 2
    // finding 4) — {{time}} is fmt.time()'s farm-local HH:mm, never the
    // browser's. Falls back to the bare status word when the record carries
    // neither timestamp (data predating #494).
    entryStateRecordedTime: "Recorded {{time}}",
    entryStateDraftTime: "Draft, saved {{time}}",
    // The attention line (#829/#864): one line, missing houses only, folding
    // into a count past the attention cap (two at 1280, one at 390 — #883
    // round 2 finding 1). {{flock}} is the house's own name.
    attentionHouseNotRecorded: "{{flock}} not recorded",
    // #911 — the brief's second, separately sourced fact: the stock read that
    // feeds it can fail while the house facts still render, and the reverse.
    // Named when one grade is short, counted when several are.
    attentionGradeBelowFloor: "{{grade}} stock is {{short}} below floor",
    attentionGradesBelowFloor: "{{grades}} grades below floor",
    attentionMore_one: "+{{count}} more",
    attentionMore_other: "+{{count}} more",
    // aria-label of a tile link; the visible tile shows name, eggs and status.
    tileLinkLabel: "{{flock}}: open today's entry",
    // The missing state has to be IN the accessible name: `aria-label` replaces
    // the link's content, so the visible "Not recorded" state is never announced.
    // Shares the "open today's entry" suffix with the recorded label so a test
    // matching tiles generically still matches both.
    tileLinkLabelMissing: "{{flock}}: no entry yet, open today's entry",
    // Hover text on a tile with no entry yet — the tile is already a link to
    // that flock's day, and this says what tapping it is for.
    recordTodayHint: "Record today",
    // #915 — the pager under a panel's list. Every figure is farm-locale
    // formatted before it reaches the string (#650). Recent orders is fetched
    // a page at a time, so its total is unknown until the last page lands and
    // the label says only how far the reader has come until then.
    pagerHouses: "Houses {{first}} to {{last}} of {{total}}",
    // The drain stopped at its ceiling, so the farm has more houses than
    // this panel read. Never plural forms — the ceiling is well past 1.
    pagerHousesAtLeast: "Houses {{first}} to {{last}} of at least {{total}}",
    housesIncompleteNotice: "Showing the first {{total}} houses. There may be more.",
    // The house COUNT is exact here; the entries behind it are not.
    entriesIncompleteNotice: "Some entries could not be read, so today's status and total cover part of the farm.",
    entriesIncompleteBrief: "Every house read so far has an entry today, but not every entry could be read.",
    pagerOrders: "Orders {{first}} to {{last}} of {{total}}",
    pagerOrdersOpen: "Orders {{first}} to {{last}}",
    pagerPrevious: "Previous page of {{panel}}",
    pagerNext: "Next page of {{panel}}",
    // a next page the server refused. The rows already on
    // screen are untouched, so this offers the page again rather than
    // replacing them with a panel error.
    pagerNextFailed: "Could not load the next page.",
    pagerRetryNext: "Retry the next page of {{panel}}",

    // Last 14 days (#654, #777): the production report's own figures —
    // submitted days only, fixed window (yesterday back). The strip plots eggs
    // per day, one slot per day; the figure below it is the server's hen-day %
    // for the last 7 finished days, and its delta against the 7 before.
    // ("Finished", not "complete": since #780 a COMPLETE day means one every
    // flock recorded, which is a different property and decides Peak and Avg.)
    trendPanelTitle: "Lay rate trend",
    // The group's summary. Every day is also a button carrying its own figure,
    // so this no longer repeats the lowest and the latest — it says what the
    // scale is and how much of the window is missing. Whole strings, not a
    // stem plus a suffix, so a locale can order its own clauses (#650).
    // Peak and average are over the days EVERY flock recorded — a partly
    // recorded day's total is a floor, so averaging it in would lower the
    // reference by however many flocks forgot. One count for the days that are
    // not complete, whichever way they fall short: the slot's own name says
    // which, and i18next selects a plural on one number, not two.
    trendStripLabel: "Eggs per day, {{range}}. Peak {{max}}, average {{avg}}. Every flock recorded every day.",
    trendStripLabelBlanks_one: "Eggs per day, {{range}}. Peak {{max}}, average {{avg}} across the periods every flock recorded. {{blank}} period is not fully recorded.",
    trendStripLabelBlanks_other: "Eggs per day, {{range}}. Peak {{max}}, average {{avg}} across the periods every flock recorded. {{blank}} periods are not fully recorded.",
    // Nothing at all in the window, so there is no peak and no average to name
    // — reporting either as 0 is the conflation #780 closed.
    trendStripLabelNone: "Eggs per day, {{range}}. No day in this window has an entry.",
    // #916 — some days have figures, but none is complete: Peak scales to the
    // largest partial day instead of falling back to nothing.
    trendStripLabelPartialScale: "Eggs per day, {{range}}. Peak {{max}}, partial periods only. No period was recorded by every flock, so there is no average.",
    // Nobody owed a filing in this window — no flock was placed yet, or the
    // last one has gone. Distinct from nobody having filed.
    trendStripLabelNoFlocks: "Eggs per day, {{range}}. No flock was on the farm in this window.",
    // #918 — the three scale states, worded exactly as the approved mockup
    // (production-flock-selector-v2.html's own `stats().caption`).
    trendScaleTitle: "Eggs per day · complete-day scale",
    // #916 — no complete day in the window, so the bars scale to the largest
    // PARTIAL total instead: distinct wording so nobody reads them as
    // full-farm output.
    trendScaleTitlePartial: "Eggs per day · partial days only",
    trendScaleTitleNone: "Eggs per day · no recorded figures",
    // Peak always renders, even as "Peak —" (fmt.count never runs on null;
    // the caller passes the dash itself) — the mockup states the absence
    // rather than omitting the word. Avg has the same rule: always one of
    // these two sentences, never hidden.
    trendPeak: "Peak {{total}}",
    trendCompleteAvg: "Complete-day avg {{total}}",
    trendNoCompleteAvg: "No complete-day average",
    // The readout for one day, and the accessible name of that day's slot.
    // The dash separates the date from the figure in every locale.
    trendDayTip_one: "{{date}} – {{total}} egg",
    trendDayTip_other: "{{date}} – {{total}} eggs",
    // Only some flocks filed, so the total is a floor and the sentence says so
    // rather than presenting it as the day's output.
    // Kept short on purpose: at 331px the longer draft ("… eggs so far, 1 of 2
    // flocks recorded") was clipped mid-word on the running panel, and this is
    // the readout carrying the most information. "N of M flocks" already says
    // the total is a floor.
    trendDayTipPartial_one: "{{date}} – {{total}} egg, {{recorded}} of {{expected}} flocks",
    trendDayTipPartial_other: "{{date}} – {{total}} eggs, {{recorded}} of {{expected}} flocks",
    // Nobody recorded that day. Distinct from a day that produced no eggs,
    // which reads as "0 eggs" above and keeps a stub on the chart (#780).
    trendDayTipNone: "{{date}} – no entry",
    // The farm had no flocks that day, so nothing was owed and nothing is
    // missing. Counting these as gaps made a new farm's first fortnight
    // announce fourteen missing filings.
    trendDayTipNoFlocks: "{{date}} – no flocks",
    henDaySubLabel_one: "Hen-day, {{range}} against the {{days}} day before",
    henDaySubLabel_other: "Hen-day, {{range}} against the {{days}} days before",
    // #914 — the card's window. {{range}} is always the window's own dates:
    // a custom range has no preset to name, and one sentence cannot be built
    // from a stem plus a suffix (#650).
    rangeSpan: "{{from}} – {{to}}",
    rangeLabel: "Range",
    rangePresetOption_one: "Last {{total}} day",
    rangePresetOption_other: "Last {{total}} days",
    rangeCustomOption: "Custom range…",
    rangeFromLabel: "From",
    rangeToLabel: "To",
    rangeApply: "Apply",
    rangeErrorIncomplete: "Enter both dates.",
    rangeErrorBeforeCalendar: "The range must leave room for an equal period before it.",
    rangeErrorOrder: "The start date must not be after the end date.",
    // The card plots finished days only, so its newest day is the farm's
    // yesterday rather than today.
    rangeErrorFuture: "The range must end on or before {{date}}.",
    rangeErrorTooLong_one: "Choose a range of at most {{days}} day.",
    rangeErrorTooLong_other: "Choose a range of at most {{days}} days.",
    // #941 — the expanded chart: the whole range as a map, with a daily window
    // that scrolls under it.
    expandLabel: "Expand",
    expandAriaLabel: "Expand the lay rate chart",
    expandClose: "Back to dashboard",
    expandEscapeHint: "Escape closes",
    expandPrev: "Earlier days",
    expandNext: "Later days",
    expandMapLabel_one: "Whole range · {{days}} day",
    expandMapLabel_other: "Whole range · {{days}} days",
    expandShown_one: "{{from}} – {{to}} shown of {{days}} day",
    expandShown_other: "{{from}} – {{to}} shown of {{days}} days",
    expandAllShown_one: "All {{days}} day shown",
    expandAllShown_other: "All {{days}} days shown",
    henDayDeltaUp: "+{{delta}} pts",
    henDayDeltaDown: "−{{delta}} pts",

    // Stock (#654, #777): one stacked bar by grade, with the ledger beside it
    // as the text of record (the track itself is hidden from assistive tech).
    stockPanelTitle: "Stock",
    noStockMessage: "No stock yet — record and submit a daily entry.",
    // The figure is rendered beside this label, so the label carries no
    // placeholder; {{count}} stays only for plural selection (#650).
    eggsAvailableLabel_one: "egg available",
    eggsAvailableLabel_other: "eggs available",
    stockLedgerLabel: "Stock by grade",
    stockCaptionRestricted: "{{restricted}} restricted",
    // #911 — the ledger's below-floor mark. The icon carries the row's own
    // sentence as its accessible name, so the warning never rests on colour.
    stockBelowFloorRowLabel: "{{grade}} is below its low-stock floor",
    stockCaptionBelowFloor: "{{grade}} stock is {{short}} below its {{floor}} floor",
    stockCaptionBelowFloorMany: "{{grades}} grades are below their low-stock floor",

    // "Recent sales" panel (hidden for ReadOnly/Denied, #127)
    salesPanelTitle: "Recent sales",
    noOrdersMessage: "No orders yet.",
    // #512 US4 (T048/T052) — an order row's own customerName came back null
    // (the customer left the caller's tenant scope between reads). Never a
    // raw id or a substituted catalog match.
    rowCustomerUnavailable: "This customer is no longer available.",
    // A draft order's row action (DIRECTION.md line 9, #883 round 2 finding
    // 5). NOT "Confirm order" — that is what this control does not do: it
    // opens the customer's whole filtered order list, never the one order
    // (no per-order deep link exists yet), so a "confirm" label would
    // overclaim a completed action (Codex CLI review round 2, finding 3).
    salesRowConfirmAction: "Review to confirm",
  },
  // Water usage capture + correction screen (Task 13, #182, batch B2).
  // `water` is in TRANSLATED_NAMESPACES, same treatment as
  // nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/dailyEntry/
  // dashboard above: es/tl are machine-drafted (#182), pending native
  // review. The two
  // closed-vocabulary displays on this screen — the Source picker + table
  // cell, and the Unit picker + table cell + the quantity label's unit
  // suffix — go through the `enums` `waterSourceLabel`/`waterUnitLabel`
  // helpers, not a key here — see WaterPage.tsx. Both families are
  // identity-labelled in English today, so wiring them changes nothing
  // visible (confirmed in the report).
  // #446 — feed usage promoted out of the Inventory drill-down to its own
  // page, mirroring the water namespace's shape (minus corrections: feed is
  // create-only; mis-entries are compensated via Inventory adjustments).
  feed: {
    contextLabel: "Feeding context",
    rationCheck: "Ration check",
    onHand: "On hand",
    issue: "Issue",
    afterIssue: "After issue",

    title: "Feed",
    logButton: "Log feed",
    logFormTitle: "Record feed",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Filters",
    allFlocksChip: "All flocks",
    allDatesChip: "All dates",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages (event handlers / promise callbacks).
    loadFailed: "Could not load flocks and feed items. Is the API up?",
    loadRecordsFailed: "Could not load feed records.",

    intro:
      "Record what each flock was fed. Stock is drawn from the oldest "
      + "purchases first and the cost estimate comes from those lots.",

    // Capture form labels
    flockLabel: "Flock",
    // #512 — the FlockPicker's closed-state trigger before a default lands.
    selectFlockOption: "Select a flock",
    depletedFlockSuffix: " — depleted, backfill only",
    itemLabel: "Item",
    // {{onHand}} is the item's current stock in {{unit}} — visible before
    // submitting, so an over-ask is caught by eye before the server refuses.
    itemOption: "{{name}} ({{onHand}} {{unit}} on hand)",
    dateLabel: "Date",
    quantityLabel: "Quantity",
    quantityLabelWithUnit: "Quantity ({{unit}})",
    noteLabel: "Note",

    // Capture form buttons
    recordFeedButton: "Record feed",

    // Inline validation messages
    quantityMustBePositive: "Quantity must be a positive number.",

    // Save-result messages
    recordedMessage: "Feed recorded.",

    // Feed is create-only — corrections are lot adjustments on Inventory.
    correctionsHint:
      "A mis-entered feeding is corrected with an Inventory adjustment on the "
      + "affected lot — feed records themselves are never edited.",

    // Records list — filters
    filterFlockLabel: "Filter by flock",
    // #512 T038 — the row-owned identity the records list was filtered on
    // (URL deep link) could not be resolved by its exact read. The filter is
    // held EXACT (never substituted with another flock); retry re-issues the
    // GET only.
    filterFlockUnavailable:
      "The recorded flock for these records is no longer available.",
    // #512 US4 (T046/T051) — a RECORD row's own flockName came back null
    // (the flock left the caller's tenant/flock scope between reads).
    // Row-owned, independent of the filter's own unavailable state above.
    rowFlockUnavailable: "This flock is no longer available.",
    inactiveItemSuffix: " — inactive, feeding out remaining stock",
    inactiveEmptyItemSuffix: " — inactive, no stock left",
    recordsHeading: "Feed usage",
    recordsCaption: "Chronological record",
    fromLabel: "From",
    toLabel: "To",
    noRecordsMatch: "No feed records match.",
    noRecordsMessage: "No feed records yet.",

    // Records table
    dateHeader: "Date",
    flockHeader: "Flock",
    itemHeader: "Item",
    amountHeader: "Amount",
    estimatedCostHeader: "Est. cost",
    noteHeader: "Note",
    loadMoreButton: "load more",
  },
  water: {
    contextLabel: "Water context",
    directMode: "Direct amount",
    meterMode: "Meter readings",
    entryMode: "Entry mode",
    readingCheck: "Reading check",
    result: "Result",

    title: "Water",
    logButton: "Log water",
    logFormTitle: "Record water",
    correctFormTitle: "Correct water",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Filters",
    allFlocksChip: "All flocks",
    allDatesChip: "All dates",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages (event handlers / promise callbacks — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadFlocksFailed: "Could not load flocks. Is the API up?",
    loadRecordsFailed: "Could not load water records.",
    concurrentEditError:
      "This record was just changed elsewhere — reload the list and retry.",

    intro:
      "Record what each flock drank — a direct amount, or meter readings (the "
      + "amount is the meter delta). Records can be corrected later; flock and "
      + "date are fixed.",

    // Capture form labels
    flockLabel: "Flock",
    // #512 — the FlockPicker's closed-state trigger before a default lands.
    selectFlockOption: "Select a flock",
    depletedFlockSuffix: " — depleted, backfill only",
    dateLabel: "Date",
    sourceLabel: "Source",
    unitLabel: "Unit",
    meterStartLabel: "Meter start",
    meterEndLabel: "Meter end",
    // {{unit}} is the ALREADY-LABELLED (waterUnitLabel) current unit — never
    // the raw wire value.
    quantityLabelWithUnit: "Quantity ({{unit}})",
    noteLabel: "Note",

    // Capture form buttons
    recordWaterButton: "Record water",
    saveCorrectionButton: "Save correction",
    cancelEditButton: "cancel edit",

    // Inline validation messages
    quantityMustBePositive: "Quantity must be a positive number.",
    bothMeterReadingsRequired: "Both meter readings are required.",

    // Save-result messages
    recordedMessage: "Water recorded.",
    recordCorrectedMessage: "Water record corrected.",

    // Records list — filters
    filterFlockLabel: "Filter by flock",
    // #512 T037 — the row-owned identity the records list was filtered on
    // (URL deep link) could not be resolved by its exact read. The filter is
    // held EXACT (never substituted with another flock); retry re-issues the
    // GET only.
    filterFlockUnavailable:
      "The recorded flock for these records is no longer available.",
    // #512 US4 (T046/T051) — a RECORD row's own flockName came back null
    // (the flock left the caller's tenant/flock scope between reads).
    // Row-owned, independent of the filter's own unavailable state above.
    rowFlockUnavailable: "This flock is no longer available.",
    recordsHeading: "Water log",
    recordsCaption: "Chronological record",
    fromLabel: "From",
    toLabel: "To",
    noRecordsMatch: "No water records match.",
    noRecordsMessage: "No water records yet.",

    // Records table
    dateHeader: "Date",
    flockHeader: "Flock",
    amountHeader: "Amount",
    sourceHeader: "Source",
    metersHeader: "Meters",
    noteHeader: "Note",
    correctButton: "correct",
    loadMoreButton: "load more",
  },
  // Egg grade catalog admin screen (Task 14, #182, batch B2 — the last B2
  // screen). `grades` is in TRANSLATED_NAMESPACES, same treatment as
  // nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/dailyEntry/
  // dashboard/water above: es/tl are machine-drafted (#182), pending native
  // review. The one closed-vocabulary display on this screen — the Type
  // picker + table cell —
  // goes through the `enums` `gradeTypeLabel` helper, not a key here — see
  // GradesPage.tsx. Size/Quality/Custom are identity-labelled in English
  // today, so wiring it changes nothing visible (confirmed in the report).
  // Grade NAMES (`g.name`) are free-form farm data, not client copy, and stay
  // raw — never routed through the catalog.
  grades: {
    // Titles. `title` is the loaded heading ("Egg grades"); `loadingTitle` is
    // the shorter pre-existing heading the two early-return states (load
    // error / still loading) used before this sweep — a pre-existing
    // inconsistency with the loaded heading, preserved verbatim rather than
    // "fixed" as a drive-by (not this task's job).
    title: "Egg grades",
    loadingTitle: "Grades",
    entitySingular: "Grade",

    // Imperative message (promise callback — see CONTRIBUTING-i18n.md's
    // imperative i18n.t() pattern).
    loadGradesFailed: "Could not load grades. Is the API up?",

    intro:
      "Saleable grades appear in daily-entry and order pickers. Deactivating "
      + "a grade removes it from pickers; existing stock and history are "
      + "unaffected. Each grade may carry a low-stock floor — the point at "
      + "which Stock and the Dashboard start warning.",

    // Buttons. `newGradeButton` (the page's action button) and
    // `newGradeDialogTitle` happen to share English text today but are
    // separate keys, one per UI role — same treatment as
    // dailyEntry:newFlockButton/newFlockDialogTitle.
    newGradeButton: "New grade",
    newGradeDialogTitle: "New grade",
    editGradeDialogTitle: "Edit grade",
    addGradeButton: "Add grade",
    // Lowercase link-styled row actions, matching sales:edit/water:correctButton.
    editButton: "edit",
    deactivateButton: "deactivate",
    activateButton: "activate",

    // Create-dialog form labels.
    nameLabel: "Name *",
    typeLabel: "Type",
    sortLabel: "Sort",
    saleableLabel: "saleable",
    // Edit-dialog's Name label carries no required marker: the row's save
    // used to be a plain button, so native constraint validation never ran on
    // this field, and the dialog keeps that parity (see GradesPage.test.tsx).
    editNameLabel: "Name",

    // Table headers — separate keys from the form labels above even where the
    // English text coincides (same treatment as water:flockLabel/flockHeader).
    nameHeader: "Name",
    typeHeader: "Type",
    sortHeader: "Sort",
    saleableHeader: "Saleable",
    statusHeader: "Status",

    // Saleable column's "yes" badge — lowercase, distinct from common.yes
    // ("Yes"); same case-sensitive-variant treatment as sales:close.
    saleableYesBadge: "Yes",

    // #911 — the per-grade low-stock floor. Owner-only to change (#729); the
    // column and the inspector show it to everyone.
    floorHeader: "Low-stock floor",
    floorLabel: "Low-stock floor (eggs)",
    floorNotSet: "Not set",
    floorHelp:
      "Warn on Stock and the Dashboard when available eggs fall below this. "
      + "Leave it blank for no warning.",
    floorOwnerOnlyMessage: "Only an Owner can change a grade's low-stock floor.",
  },
  // Feed & inventory catalog + receiving/usage/correction screen (Task 16,
  // #182, batch B3 — the biggest B3 screen). `inventory` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa/dailyEntry/dashboard/water/grades above: es/tl
  // are machine-drafted (#182), pending native review. Two closed-vocabulary
  // displays go through `enums` helpers rather than a key here — see
  // InventoryPage.tsx:
  //   1. Category — the New/edit item picker option AND the items-table
  //      Category cell both use `inventoryCategoryLabel`; the "not feedable"
  //      message also interpolates the labelled category, never the raw
  //      wire value.
  //   2. The movement LEDGER's Type cell uses `inventoryMovementLabel` (the
  //      raw wire value, identity-labelled in English). The Correct-stock
  //      dialog's Type PICKER is deliberately NOT wired to that helper: its
  //      two options show decorated screen copy ("Adjustment (±)", "Discard
  //      (write-off)") that isn't the ledger's identity label, so it stays a
  //      plain `inventory` key (adjustTypeAdjustmentOption/
  //      adjustTypeDiscardOption).
  // The Active/Inactive status badge uses `statusLabel` (identity in English);
  // `status=` itself stays the raw wire value. `unitCode`/`unit` and item/lot
  // names are free-form farm DATA, not client copy, and stay raw — never
  // routed through a catalog or enum helper.
  inventory: {
    movementPolicy: "Usage is recorded on Feed. Stock corrections remain auditable.",
    movementHeading: "Movement ledger",
    chooseAnotherItem: "Choose another item",
    title: "Feed & inventory",
    intro:
      "Receive stock as purchases; every change lands in the item's movement "
      + "ledger. Record feed usage against flocks on the Feed page.",

    // Imperative messages (event handlers / promise callbacks — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadInventoryFailed: "Could not load inventory. Is the API up?",
    invalidCostError: "Invalid cost.",
    itemCreatedMessage: "Item created.",
    loadLedgerFailed: "Could not load the movement ledger.",
    loadLotsFailed: "Could not load the item's lots.",
    quantityMustBePositive: "Quantity must be a positive number.",
    purchaseRecordedMessage: "Purchase recorded — stock received.",
    adjustQuantityRequired: "Adjustment quantity must be a non-zero number (negative removes stock).",
    adjustReasonRequired: "A reason is required for corrections.",
    correctionRecordedMessage: "Correction recorded in the ledger.",

    // Page-head button + New/edit item dialogs
    newItemButton: "New item",
    newItemDialogTitle: "New inventory item",
    editItemDialogTitle: "Edit item",
    itemNameLabel: "Item name *",
    editItemNameLabel: "Item name",
    categoryLabel: "Category",
    unitLabel: "Unit *",
    editUnitLabel: "Unit",
    defaultCostLabel: "Default cost/unit",
    addItemButton: "Add item",

    // Item panel (opened item)
    itemPanelHeading: "{{name}} — {{quantity}} {{unit}} on hand",
    recordPurchaseButton: "Record purchase",
    // #446 — the usage dialog moved to the /feed page; the panel keeps a
    // deep link that arrives with this item preselected.
    recordUsageLink: "Record usage on the Feed page",
    correctStockButton: "Correct stock",
    // {{category}} is the ALREADY-LABELLED (inventoryCategoryLabel) category —
    // never the raw wire value. "Feed, Supplement, and Additive" names the
    // fixed feedable set (mirrors FEEDABLE_CATEGORIES) as screen prose, not a
    // dynamic enum render.
    notFeedableMessage:
      "{{category}} items aren't fed to flocks — usage applies to Feed, "
      + "Supplement, and Additive items only.",
    correctionsNeedAdminMessage: "Stock corrections need an admin.",
    noLotsMessage: "No lots yet — corrections target a received lot.",

    // Record-purchase dialog
    recordPurchaseDialogTitle: "Record purchase — {{name}}",
    receivedLabel: "Received",
    // {{unit}} is the item's free-form unit code (DATA), not an enum label —
    // shared verbatim across the purchase/usage/adjust dialogs.
    quantityLabelWithUnit: "Quantity ({{unit}})",
    unitCostLabel: "Unit cost",
    unitCostWithCurrencyLabel: "Unit cost ({{code}})",
    costPlaceholderItemDefault: "item default",
    costPlaceholderRequired: "required",
    lotNumberLabel: "Lot #",
    expiryLabel: "Expiry",
    noteLabel: "Note",
    recordPurchaseSubmitButton: "Record purchase",

    // Record-usage dialog
    flockLabel: "Flock",
    depletedFlockSuffix: " (depleted — backfill only)",
    dateLabel: "Date",

    // Correct-stock dialog. The Type picker's two options are DECORATED
    // screen copy, not the ledger's inventoryMovementLabel identity text —
    // see the namespace header comment above.
    correctStockDialogTitle: "Correct stock — {{name}}",
    lotFieldLabel: "Lot",
    typeLabel: "Type",
    adjustTypeAdjustmentOption: "Adjustment (±)",
    adjustTypeDiscardOption: "Discard (write-off)",
    adjustQuantityPlaceholderDiscard: "amount discarded",
    adjustQuantityPlaceholderCorrection: "± correction",
    reasonLabel: "Reason *",
    recordCorrectionButton: "Record correction",

    // Movement ledger table
    noMovementsMessage: "No movements yet — record a purchase above.",
    loadMoreButton: "load more",

    // Items table
    nameHeader: "Name",
    categoryHeader: "Category",
    onHandHeader: "On hand",
    defaultCostHeader: "Default cost",
    statusHeader: "Status",
    openButton: "open",
    editButton: "edit",
    deactivateButton: "deactivate",
    activateButton: "activate",
    // #987 — the phone list. The item name leads line 1, so the row carries
    // no date and Details holds the columns the two lines drop.
    itemsHeading: "Items",
    itemsCaption: "Name order",
    unitHeader: "Unit",
    lotsHeader: "Lots",
    lotsOpenValue: "{{lots}} open",
    costPerUnitShort: "{{cost}} / {{unit}}",
  },
  // Product catalog — what the farm sells — + packed-unit (egg-unit)
  // conversions admin screen (Task 17, #182, batch B3 — second B3 screen).
  // `products` is in TRANSLATED_NAMESPACES, same treatment as
  // nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/dailyEntry/
  // dashboard/water/grades/inventory above: es/tl are machine-drafted (#182),
  // pending native review. The Active/Inactive status display on BOTH
  // tables (the products table's StatusBadge and the packed-unit table's plain-text
  // cell) goes through the `enums` `statusLabel` helper, not a key here —
  // see ProductsPage.tsx. `unitCode`/`defaultUnit`, product names, and grade
  // names are free-form farm/API DATA, not client copy, and stay raw — never
  // routed through the catalog or an enum helper. `eggsPerUnit` below is the
  // one COPY string that interpolates a raw DATA value (the packed-unit
  // dialog's title).
  products: {
    title: "Products",
    entitySingular: "Product",
    packedUnitEntitySingular: "Packed unit",

    // Imperative messages (the mount-effect catch, and the price parser's
    // thrown errors — caught inside the create/edit submit handlers — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadCatalogFailed: "Could not load the catalog. Is the API up?",
    enterPriceAsNumber: "Enter the price as a plain number.",
    noDecimalPlaces: "This currency has no decimal places.",
    atMostDecimals: "At most {{count}} decimal places for this currency.",
    // A 409 on save: the dialog is rebound to the other admin's values.
    conflictRebindMessage:
      "This product was changed by someone else — the form now shows the "
      + "latest values; re-apply your changes.",
    packedUnitConflictRebindMessage:
      "This packed unit was changed by someone else — the form now shows the "
      + "latest values; re-apply your changes.",

    intro:
      "What the farm sells. Each egg product maps to an egg grade — sales "
      + "draw stock from that grade's lots. Deactivating removes a product "
      + "from pickers; history keeps its name.",

    // Page-head button + New/edit product dialogs. `newProductButton` (the
    // page's action button) and `newProductDialogTitle` share English text
    // today but are separate keys, one per UI role — same treatment as
    // dailyEntry:newFlockButton/newFlockDialogTitle.
    newProductButton: "New product",
    newProductDialogTitle: "New product",
    editProductDialogTitle: "Edit product",

    // Product form labels — identical text in both the create and edit
    // dialogs, so one key each covers both (like inventory:defaultCostLabel).
    nameLabel: "Name",
    gradeLabel: "Grade",
    pickGradeOption: "Pick a grade…",
    soldPerLabel: "Sold per",
    // {{code}} is the account's (create dialog) or the row's own snapshot
    // (edit dialog) currency code — free-form DATA, shared verbatim by both.
    defaultPriceLabel: "Default price",
    defaultPriceWithCurrencyLabel: "Default price ({{code}})",
    // Lowercase placeholder text, distinct from common.optional ("Optional")
    // — same case-sensitive-variant treatment as grades:saleableYesBadge.
    priceOptionalPlaceholder: "optional",
    notesLabel: "Notes",
    addProductButton: "Add product",

    // Packed-unit (egg-unit-conversion) dialog. {{unitCode}} is the
    // conversion's free-form unit code (DATA) — this is COPY with a data
    // interpolation, not an enum render.
    eggsPerUnit: "Eggs per {{unitCode}}",
    // Fallback dialog title before a conversion is selected — in practice
    // never visible (the dialog only opens once editingConv is set), kept
    // for source fidelity with the pre-sweep ternary.
    packedUnitDialogTitle: "Packed unit",
    eggsPerUnitFieldLabel: "Eggs per unit",
    // Lowercase checkbox label, distinct from enums:status.Active ("Active")
    // — this is the form field, not a status display.
    activeCheckboxLabel: "active",

    // Products table — separate keys from the form labels above even where
    // the English text coincides (same treatment as water:flockLabel/
    // flockHeader).
    noProductsMessage: "No products yet.",
    nameHeader: "Name",
    gradeHeader: "Grade",
    soldPerHeader: "Sold per",
    defaultPriceHeader: "Default price",
    // Shared by BOTH tables on this screen (products + packed units) — same
    // word, same status-column meaning, on the same page.
    statusHeader: "Status",
    // Row-action links, shared by BOTH tables' edit buttons (same meaning:
    // open that row's edit dialog).
    editButton: "edit",
    deactivateButton: "deactivate",
    activateButton: "activate",

    // Packed units table
    packedUnitsHeading: "Packed units",
    packedUnitsIntro:
      "How many eggs each unit holds when selling (a carton is 12, 18, or "
      + "30 depending on your market — set yours). Changing a unit only "
      + "affects future sales; recorded orders keep the count they were "
      + "sold with.",
    unitHeader: "Unit",
    eggsPerUnitHeader: "Eggs per unit",
    alwaysOneMessage: "always 1",
  },
  // Egg stock summary + drill-down screen — by-grade balances expand into
  // lots, and each lot expands into its movement ledger (Task 18, #182, batch
  // B3 — third B3 screen). `stock` is in TRANSLATED_NAMESPACES, same
  // treatment as nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/
  // dailyEntry/dashboard/water/grades/inventory/products above: es/tl are
  // machine-drafted (#182), pending native review. The one closed-vocabulary
  // display on this screen — the movement ledger's Type cell — goes through the
  // `enums` `stockMovementLabel` helper, not a key here — see StockPage.tsx.
  // All eight EggMovementType values are identity-labelled in English today,
  // so wiring it changes nothing visible (confirmed in the report). There is
  // no Active/Inactive status display on this screen. Grade/lot names, dates,
  // and quantity/delta values are free-form farm DATA, not client copy, and
  // stay raw — never routed through the catalog or an enum helper.
  stock: {
    restrictionPolicy: "Restricted stock is present but cannot be allocated to sales.",
    gradesLabel: "Grades",
    noRestrictions: "No restrictions",

    // #911 — the board-level band and the per-row treatment. The tag is an
    // icon AND a word, and `belowFloorTagLabel` is the accessible name that
    // states the whole fact, so nothing here depends on the warm tint.
    floorBandTitle_one: "{{count}} grade is below its low-stock floor",
    floorBandTitle_other: "{{count}} grades are below their low-stock floor",
    floorBandItem: "{{grade}} is {{short}} below its {{floor}} floor",
    belowFloorTag: "Below floor",
    belowFloorTagLabel:
      "Below low-stock floor: {{available}} available, {{short}} below the {{floor}} egg floor",
    shortfallLine: "{{short}} below the {{floor}} floor",
    floorAbove: "Floor {{floor}} · {{over}} above",
    floorNotSet: "No floor set",
    floorPolicy: "Low-stock floors are set per grade on Egg grades.",
    title: "Stock",

    // Imperative messages (mount-effect / drill-down catch handlers — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadStockFailed: "Could not load stock. Is the API up?",
    loadLotsFailed: "Could not load the grade's lots.",
    loadMovementsFailed: "Could not load the lot's movements.",

    noStockMessage: "No stock yet — record and submit a daily entry.",

    // By-grade stock table
    // Shared by BOTH tables on this screen (by-grade balances + the lots
    // drill-down) — same word, same "quantity available" meaning, on the
    // same page, same treatment as products:statusHeader.
    availableHeader: "Available",
    restrictedHeader: "Restricted",
    lotsButton: "lots",
    hideLotsButton: "hide lots",
    // {{available}}/{{grades}} are the client-side reduce totals — plain
    // numeric DATA, not enum-labelled.
    totalAvailableMessage:
      "{{available}} eggs available across {{grades}} grade(s). "
      + "Restricted = under medication withdrawal, blocked from sale.",

    // Lots drill-down (per grade)
    lotsHeading: "Lots",
    noLotsMessage: "No lots for this grade yet.",
    noLotsMatch: "No lots match — try a different date range.",
    producedOnHeader: "Produced on",
    producedHeader: "Produced",
    historyButton: "history",
    hideHistoryButton: "hide history",
    // #465 — server-side paging + production-date window over the lots table,
    // so old lots stay reachable. Same wording as the History/Audit filters.
    fromLabel: "From",
    toLabel: "To",
    loadMoreButton: "load more",

    // Movement ledger drill-down (per lot). Type reads the RAW server value
    // through stockMovementLabel — the full EggMovementType enum is covered
    // (the #406 write-off dialog's type picker reuses the same labels).
    movementLedgerHeading: "Movement ledger",
    movementLedgerIntro:
      "Every change to this lot's available eggs — the running sum always "
      + "equals the balance above.",
    ledgerWhenHeader: "When (UTC)",
    ledgerTypeHeader: "Type",
    ledgerChangeHeader: "Change",
    ledgerReasonHeader: "Reason",

    // #406 — per-lot write-off / reconciliation (Owner/Manager only). Type
    // options reuse enums:stockMovement.* via stockMovementLabel.
    writeOffButton: "write off",
    writeOffNeedsAdminMessage: "Stock corrections need an Owner or Manager.",
    writeOffDialogTitle: "Correct stock — lot of {{date}}",
    writeOffTypeLabel: "Type",
    writeOffDirectionLabel: "Direction",
    writeOffDirectionRemoveOption: "Remove eggs (lost or fewer than recorded)",
    writeOffDirectionAddOption: "Add eggs back (recount found more)",
    writeOffQuantityLabel: "Eggs",
    writeOffReasonLabel: "Reason",
    writeOffPreviewMessage: "{{current}} → {{result}} available",
    writeOffSubmitButton: "Record correction",
    writeOffRecordedMessage: "Stock correction recorded — {{available}} now available.",
    writeOffQuantityRequired: "Enter how many eggs.",
    writeOffReasonRequired: "A reason is required for corrections.",
    writeOffOutOfRangeMessage:
      "The result must stay between 0 and the {{produced}} this lot produced. "
      + "A recount above production is a daily-entry adjustment.",
  },
  // Flock roster + bird ledger — create/edit identity fields, deplete/archive/
  // reactivate lifecycle, and mortality/cull/adjustment movements (Task 19,
  // #182, batch B3 — the last B3 screen (B4–B6 still remain in the sweep).
  // `flocks` is in TRANSLATED_NAMESPACES, same treatment as
  // nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/dailyEntry/
  // dashboard/water/grades/inventory/products/stock above: es/tl are
  // machine-drafted (#182), pending native review. Two closed-vocabulary
  // displays go through `enums` helpers rather than a key here — see
  // FlocksPage.tsx:
  //   1. The bird ledger's Type PICKER (Cull/Adjustment — Mortality is
  //      system-generated from daily-entry deaths, so it never appears there)
  //      AND the ledger's Type CELL (the full Mortality/Cull/Adjustment
  //      vocabulary) both use `flockMovementLabel`.
  //   2. The flocks table's Status badge uses `statusLabel` (identity in
  //      English); `status=` itself stays the raw wire value.
  // Both are identity-labelled in English today, so wiring them changes
  // nothing visible (confirmed in the report). Flock `name`/`breed` are
  // free-form farm DATA, not client copy, and stay raw — never routed through
  // the catalog or an enum helper.
  flocks: {
    title: "Flocks",
    entitySingular: "Flock",

    // Imperative messages (mount-effect / ledger-load catch handlers — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadFlocksFailed: "Could not load flocks. Is the API up?",
    loadMovementsFailed: "Could not load movements.",
    // A 409 on save: the dialog is rebound to the other admin's values.
    conflictRebindMessage:
      "This flock was changed by someone else — the form now shows the "
      + "latest values; re-apply your changes.",
    conflictRebindFailedMessage:
      "This flock was changed by someone else, and its latest values could "
      + "not be loaded — close the form and try again.",

    newFlockButton: "New flock",
    intro:
      "Deplete when the birds are gone; archive to hide a flock from pickers and "
      + "the dashboard. History keeps resolving archived flocks' names.",

    // New-flock dialog (F131)
    newFlockDialogTitle: "New flock",
    nameLabel: "Name *",
    breedLabel: "Breed *",
    placedLabel: "Placed",
    // Reused verbatim by the record-movement dialog below (same text, no
    // asterisk in either) — same treatment as inventory:defaultCostLabel/
    // quantityLabelWithUnit reused across that screen's dialogs.
    birdsLabel: "Birds",
    addFlockButton: "Add flock",

    // Edit-flock dialog — seeded from the row.
    editFlockDialogTitle: "Edit flock",
    editNameLabel: "Edit name",
    editBreedLabel: "Edit breed",
    editPlacedLabel: "Edit placement date",
    editCountLabel: "Edit bird count",

    // Show-archived toggle. {{count}} is the client-side archived-flock
    // count — plain numeric DATA, not enum-labelled.
    showArchivedLabel: "show {{count}} archived",

    noFlocksMessage: "No flocks yet.",
    noFlocksMatch: "No flocks match — every flock is archived right now.",

    // Flocks table — separate keys from the form labels above even where the
    // English text coincides (same treatment as water:flockLabel/
    // flockHeader).
    nameHeader: "Name",
    breedHeader: "Breed",
    placedHeader: "Placed",
    ageHeader: "Age",
    birdsHeader: "Birds",
    statusHeader: "Status",
    // {{weeks}} is the client-side ageWeeks() computation — plain numeric
    // DATA, not enum-labelled.
    ageWeeksSuffix: "{{weeks}} wk",

    // Row actions — lowercase link-styled buttons, same treatment as
    // sales:edit/grades:editButton. openLedgerButton/closeLedgerButton toggle
    // the bird-ledger panel below, same treatment as stock:lotsButton/
    // hideLotsButton.
    editButton: "edit",
    depleteButton: "deplete",
    archiveButton: "archive",
    reactivateButton: "reactivate",
    openLedgerButton: "birds",
    closeLedgerButton: "close",

    // Deplete/archive confirm dialogs (title / body / confirmLabel). {{name}}
    // is the flock's free-form NAME (DATA), not client copy.
    depleteConfirmTitle: "Deplete \"{{name}}\"?",
    depleteConfirmBody:
      "The flock stops accepting new entries. Backfilling past dates still works.",
    depleteConfirmLabel: "Deplete flock",
    archiveConfirmTitle: "Archive \"{{name}}\"?",
    archiveConfirmBody:
      "It disappears from pickers and the dashboard, and accepts nothing new.",
    archiveConfirmLabel: "Archive flock",

    // Bird ledger panel. {{name}} is the flock's free-form NAME (DATA).
    ledgerHeading: "Bird ledger — {{name}}",
    ledgerIntro: "Mortality rows come from submitted daily entries.",
    ledgerIntroAdminNote:
      " Record culls here; use a negative adjustment to correct a miscount.",
    ledgerIntroWorkerNote: " Recording culls and adjustments needs an admin.",
    recordMovementButton: "Record movement",

    // Record-movement dialog. The Type picker's two options read the
    // ledger's OWN identity label (flockMovementLabel) — see the namespace
    // header comment above.
    recordMovementDialogTitle: "Record bird movement",
    dateLabel: "Date",
    typeLabel: "Type",
    noteLabel: "Note",
    recordButton: "Record",

    noMovementsMessage: "No movements yet — the flock is at its initial count.",

    // Movement ledger table — separate keys from the form labels above even
    // where the English text coincides (same treatment as the flocks table
    // above).
    ledgerDateHeader: "Date",
    ledgerTypeHeader: "Type",
    ledgerBirdsHeader: "Birds",
    ledgerNoteHeader: "Note",
    loadMoreButton: "load more",
  },
  // Farm settings — Owner-only localization + logo (#123, #149) + the currency
  // lock (§4.6) (Task 21, #182, batch B4). `settings` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa/dailyEntry/dashboard/water/grades/inventory/
  // products/stock/flocks above: es/tl are machine-drafted (#182), pending
  // native review.
  // DATA left raw, never routed through this catalog: the timezone list
  // (Intl.supportedValuesOf), the locale/currency VALUES the admin types, the
  // "en-US" locale-format example (allowlisted in i18n-scan-allowlist.txt),
  // and the curated palettes' lowercase ids (aubergine/forest/slate/
  // terracotta — matched by exact-match CSS selectors and written into
  // data-brand). Their DISPLAY names (paletteAubergine etc. below) ARE copy.
  // Enum wiring: the Unit system and First day of week SELECTs are closed
  // vocabularies, so their OPTION text is rendered through the shared
  // `enums.ts` helpers (unitSystemLabel/weekdayLabel — both pre-built for
  // this screen, identity labels, no visible change) rather than a key here;
  // unitSystemLabel/firstDayOfWeekLabel below are the FIELD labels, not the
  // option text. The four palette ids have no cross-screen enum family (this
  // is their only render site), so their display names are flat keys here
  // instead — see the PALETTE_LABEL_KEYS map in settings/PaletteFieldset.tsx.
  settings: {
    eyebrow: "Farm configuration",
    heading: "Farm settings",
    intro:
      "How this farm names itself, and the locale, timezone and currency it "
      + "records and reads its work in.",
    loadFailedMessage: "Could not load farm settings.",

    identityImagesHeading: "Identity & images",
    imageGuidanceHeading: "Image guidance",

    // Logo panel
    logoSectionHeading: "Logo",
    logoAlt: "Current farm logo",
    logoLoadingMessage: "Loading the logo…",
    logoLoadFailedMessage: "The logo could not be loaded.",
    logoNoneMessage: "No logo set — the sidebar shows the Cluckwork mark.",
    uploadLogoButton: "Upload a logo",
    replaceLogoButton: "Replace the logo",
    removeLogoButton: "Remove",
    // {{cap}} is formatByteCap()'s already-formatted string (e.g. "2 MB") —
    // client-side arithmetic, never routed through i18n.language.
    logoRulesHint:
      "PNG, JPEG or WebP, up to {{cap}} and 4096 px a side. Animated "
      + "images are not accepted. The image is stored re-written, with "
      + "camera and location metadata removed.",
    // <Trans> key — the only string on this screen interleaving JSX
    // (<strong>square</strong>), see CONTRIBUTING-i18n.md.
    logoSquareHint:
      "The logo shows small in the sidebar, about the height of a line of "
      + "text. A simple mark and a wide wordmark both read fine there. What "
      + "does not work is a <strong>detailed</strong> picture — at that size "
      + "it shrinks to something unreadable, so give it to the banner below "
      + "instead. A transparent background on a light design works best.",
    logoWorkingMessage: "Working…",
    logoUpdatedMessage: "Logo updated.",
    logoRemovedMessage: "Logo removed.",
    // {{actualKb}}/{{limitKb}} are plain numeric DATA (the picked file's size
    // and the server's own configured cap), not enum-labelled.
    logoOversizeMessage: "That image is {{actualKb}} KB. The limit is {{limitKb}} KB.",
    removeLogoConfirmTitle: "Remove the farm logo?",
    removeLogoConfirmBody:
      "The sidebar goes back to the Cluckwork mark. You can upload another "
      + "at any time.",
    removeLogoConfirmLabel: "Remove logo",

    // Banner panel (#179)
    bannerSectionHeading: "Banner",
    bannerAlt: "Current farm banner",
    bannerLoadingMessage: "Loading the banner…",
    bannerLoadFailedMessage: "The banner could not be loaded.",
    bannerNoneMessage: "No banner set — the post-login splash is skipped.",
    uploadBannerButton: "Upload a banner",
    replaceBannerButton: "Replace the banner",
    removeBannerButton: "Remove",
    bannerRulesHint:
      "PNG, JPEG or WebP, up to {{cap}} and 4096 px a side. Shown full-size on "
      + "a post-login splash, once per sign-in — a wide or detailed image works "
      + "well here, unlike the small sidebar logo above.",
    bannerWorkingMessage: "Working…",
    bannerUpdatedMessage: "Banner updated.",
    bannerRemovedMessage: "Banner removed.",
    bannerOversizeMessage: "That image is {{actualKb}} KB. The limit is {{limitKb}} KB.",
    removeBannerConfirmTitle: "Remove the farm banner?",
    removeBannerConfirmBody:
      "The post-login splash is skipped until another banner is uploaded.",
    removeBannerConfirmLabel: "Remove banner",

    // Localization form
    localizationSectionHeading: "Localization",
    countingSalesSectionHeading: "Counting & sales",
    dateTimeFormatsSectionHeading: "Date & time formats",
    farmNameLabel: "Farm name",
    timezoneLabel: "Timezone",
    timezoneUnknownWarning:
      "This browser does not know that timezone, so dates here would follow "
      + "the device instead of the farm. Pick one from the list.",
    localeLabel: "Locale",
    currencyLabel: "Currency",
    // {{code}} is the farm's currency CODE (DATA, e.g. "USD"), not enum-labelled.
    currencyLockedNote:
      "The currency is fixed at {{code}}: this farm has already recorded "
      + "amounts in it. Recorded money is never re-priced, so changing this "
      + "would leave every stored total meaning something else.",
    unitSystemLabel: "Unit system",
    // #444 — the pack unit Daily Entry's +/− buttons count by for everyone on
    // this farm, unless a person picks their own on the Account screen.
    defaultStepperUnitLabel: "Daily Entry counting unit",
    defaultStepperUnitHint:
      "How much the Daily Entry +/− buttons count by for everyone on this farm "
      + "— for example Tray to count by the tray (30 eggs) instead of one egg at "
      + "a time. Each person can pick their own on their Account screen.",
    // #612 — how a restricted plain Worker's sale confirmation may draw
    // stock. Owner, Manager, and Sales confirmations are always farm-wide
    // regardless of this setting (ReadOnly cannot confirm at all).
    workerSaleAllocationPolicyLabel: "Worker sale allocation",
    workerSaleAllocationPolicyHint:
      "Controls which egg lots a restricted plain Worker's sale can draw "
      + "from. Assigned flocks only is the default; owners can "
      + "opt a farm into all farm flocks.",
    // #727 — whole percents, because this is the only numeric input on this
    // screen and type="number" disagrees with itself across browsers about
    // `,` versus `.`. Storage is basis points, so finer steps are a UI change.
    maxDiscountPercentLabel: "Maximum discount",
    maxDiscountPercentHint:
      "The largest discount a Sales or Worker user may put on one sale line, as "
      + "a whole percent of that line's list price. Leave it blank for no limit. "
      + "0 is not the same as blank: it means sales staff may give nothing away. "
      + "An owner or manager can always confirm an order that goes over it.",
    firstDayOfWeekLabel: "First day of week",
    // Reused for the First-day-of-week "no override" option AND both the
    // date/time format placeholders — same English text, same meaning, in
    // all three spots.
    followLocaleOption: "Follow the locale",
    paletteLegend: "Farm palette",
    paletteHint:
      "The accent colour for everyone on this farm. Each person still "
      + "chooses light or night mode for themselves.",
    palettePreviewHint: "Previewing. Select {{save}} to keep this palette.",
    // Curated palette DISPLAY names (#149) — the ids themselves stay raw DATA
    // (see the namespace header comment above).
    paletteAubergine: "Aubergine",
    paletteForest: "Forest",
    paletteSlate: "Slate",
    paletteTerracotta: "Terracotta",
    dateFormatLabel: "Date format",
    timeFormatLabel: "Time format",
    // #452 — the dropdown's escape hatch to the free-text field, and that
    // field's own labels (distinct from dateFormatLabel/timeFormatLabel,
    // the dropdown's labels, since both a select and a text field are on
    // screen at once while "Custom…" is chosen).
    customFormatOption: "Custom…",
    customDateFormatLabel: "Custom date format",
    customTimeFormatLabel: "Custom time format",
    savingButton: "Saving…",
    saveButton: "Save settings",
    effectNote:
      "The timezone applies everywhere as soon as it is saved. Locale, unit "
      + "system and the format overrides are recorded against the farm and "
      + "will drive how amounts, dates and measurements are displayed once "
      + "that formatting lands.",
    saveScopeNote: "Image actions are separate from Save settings.",
    savedMessage: "Settings saved.",

    // Imperative messages (event handlers — see CONTRIBUTING-i18n.md's
    // imperative i18n.t() pattern).
    versionConflictMessage:
      "Someone else changed these settings while this screen was open. "
      + "Reload and try again.",
    saveReadBackFailedMessage:
      "Saved. This screen could not read the settings back — reload the "
      + "page before saving again.",
    refreshFailedMessage:
      "Saved. The rest of the app could not pick the change up — reload the "
      + "page to be sure it is applied everywhere.",
  },
  // Users admin screen — the user list plus create/edit/password/flock-
  // scoping dialogs (Task 22, #182, batch B4). `users` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa/dailyEntry/dashboard/water/grades/inventory/
  // products/stock/flocks/settings above: es/tl are machine-drafted (#182),
  // pending native review.
  // Role enum wiring: the table's Role cell, the create-form Role picker's
  // option text, and the create-success message all render the closed
  // `role` vocabulary through roleLabel() (enums.ts) rather than a key here
  // — see the `enums` namespace header comment below for the one
  // intentional visible change that wiring makes (ReadOnly -> "Read-only").
  // adminRoleOption below is the one exception: the picker's Admin option
  // carries an extra "(owner)" qualifier that isn't part of the role's
  // identity label, so it wraps roleLabel("Admin") rather than being used
  // as the option text on its own.
  users: {
    heading: "Users",
    entitySingular: "User",
    newUserButton: "New user", // reused verbatim as the create-dialog title
    roleDescription:
      "Workers record the day's work (optionally narrowed to assigned "
      + "flocks). Managers additionally correct, void, and manage operational catalogs. Sales "
      + "handles customers, orders, and payments. Read-only sees stock, "
      + "history, and reports. Admin (owner) does everything, including Farm settings, branding, "
      + "and user management.",

    // Create-user dialog
    emailFieldLabel: "Email *",
    passwordFieldLabel: "Password (min 12 chars) *",
    nameFieldLabel: "Name", // reused verbatim by the edit-user dialog below
    roleFieldLabel: "Role",
    // {{label}} is roleLabel("Admin") ("Admin", identity) — see the
    // namespace header comment above.
    adminRoleOption: "{{label}} (owner)",
    createUserButton: "Create user",

    // #308/#360 — step-up re-confirmation for every durable user-access
    // mutation. Every dialog shows ConfirmItsYou's shared hint (#1398).
    stepUpFieldLabel: "Your current password *",
    // #1279 — the step-up dialogs' code field; the full auth:secondFactorCode
    // label does not fit there at 390px. The field adds its own asterisk.
    stepUpCodeFieldLabel: "Authenticator or recovery code",

    // Users table
    emailColumnHeader: "Email",
    nameColumnHeader: "Name",
    roleColumnHeader: "Role",
    statusColumnHeader: "Status",
    editButton: "edit",
    resetPasswordButton: "password",
    changeRoleButton: "role",
    changeRoleSubmitButton: "Change role",
    changeEmailButton: "change email",
    changeEmailSubmitButton: "Change email",
    flocksButton: "flocks",
    // #356/#908 — row actions and their badge. Disabled rows render muted with
    // this badge (StatusBadge tinted via "Inactive", labelled "Disabled"
    // rather than the generic term); an active row uses statusLabel("Active")
    // (i18n/enums.ts) rather than a second Active translation (#688).
    disabledBadge: "Disabled",
    disableButton: "disable",
    enableButton: "enable",

    // Flock-access dialog (per-worker scoping). {{email}} is the user's
    // email — DATA, not client copy.
    flockAccessTitle: "Flock access — {{email}}",
    flockAccessHint:
      "No assignments = the worker can record for any flock. The first "
      + "assignment narrows them to the listed flocks only.",
    noAssignmentsMessage: "No assignments — account-wide access.",
    removeAssignmentButton: "remove",
    assignFlockButton: "Assign flock",
    flockLabel: "Flock",
    // #512 — the assignment picker is a FlockPicker: the closed trigger shows
    // this until a flock is committed (or the blank = account-wide default).
    selectFlockOption: "Select a flock",
    doneButton: "Done",
    // #612 — a promoted user keeps their rows, but only a plain Worker is
    // ever narrowed by them: the retained rows below are inert until (or
    // unless) this person is demoted back to Worker.
    retainedAssignmentsHint:
      "This person is no longer a plain Worker, so these retained flock "
      + "assignments have no effect on their access. They can still be removed.",
    inactiveAssignmentLabel: "inactive",
    assignmentsWorkerOnlyHint: "Flock assignments only apply to a plain Worker.",
    // #512 US4 (T051) — an assignment row's own two states: a deliberate
    // `flockId === null` (account-wide) choice, versus a non-null flockId
    // whose row-owned name came back null (the flock left the caller's
    // scope between reads). Never a raw id fragment.
    farmWideAssignmentLabel: "farm-wide",
    assignmentFlockUnavailable: "This flock is no longer available.",

    // Edit-user dialog. {{email}} is DATA.
    editUserTitle: "Edit user — {{email}}",
    clearNameHint: "Leave blank to clear the name.",

    // Set-password dialog. {{email}} is DATA.
    setPasswordTitle: "Set password — {{email}}",
    passwordDialogHint:
      "You don't need their current password. Setting it signs them out "
      + "of every device — tell them the new password directly.",
    newPasswordFieldLabel: "New password (min 12 chars) *",
    confirmPasswordFieldLabel: "Confirm new password *",
    setPasswordButton: "Set password",

    // Change-role dialog (#355). {{email}} is DATA.
    changeRoleTitle: "Change role — {{email}}",
    roleDialogHint:
      "Changing someone's role signs them out of every device. The "
      + "account's last Owner cannot be demoted, and you cannot change "
      + "your own role — ask another Owner.",

    changeEmailTitle: "Change email — {{email}}",
    changeEmailHint:
      "This address becomes the user's next login immediately and their open sessions end. "
      + "No confirmation email is sent.",
    loginEmailFieldLabel: "Login email",
    duplicateEmailMessage: "A user with this email already exists.",
    lastOwnerEmailMessage: "Add a second Owner before changing your own login email.",

    // #356 — the single disable/enable dialog: it IS the confirmation, shared
    // by both modes (unconditional step-up proof, matching the other durable
    // user-access prompts). {{email}} is DATA.
    disableStepUpTitle: "Disable — {{email}}",
    enableStepUpTitle: "Enable — {{email}}",
    disableSubmitButton: "Disable",
    enableSubmitButton: "Enable",
    // Destructive warning shown in the disable dialog body — what disabling
    // actually does, since this dialog is the only confirmation there is.
    disableWarningBody:
      "They will be signed out of every device immediately and won't be "
      + "able to sign in again until you re-enable them.",
    // The reason is OPTIONAL (DisableUserCommand.Reason is nullable) — the
    // label says so plainly rather than following the "Field *" = required
    // convention used elsewhere on this page.
    disableReasonFieldLabel: "Reason (optional)",

    // Imperative messages (event handlers — see CONTRIBUTING-i18n.md's
    // imperative i18n.t() pattern). {{email}} is DATA; {{role}} is
    // roleLabel(role) — see the namespace header comment above.
    createSuccessMessage: "{{role}} account created for {{email}}.",
    passwordMismatchMessage: "The passwords don't match.",
    passwordSetMessage:
      "Password set for {{email}}. They have been signed out everywhere.",
    updatedMessage: "Updated {{email}}.",
    roleChangedMessage: "{{email}} is now {{role}}.",
    emailChangedMessage: "Login email changed to {{email}}.",
    userDisabledMessage: "{{email}} has been disabled.",
    userEnabledMessage: "{{email}} has been re-enabled.",

    // #1280 — an Owner resets another user's two-factor authentication. The
    // dialog's identity line names the target, as the #1275 design draws it.
    twoFactorField: "Two-factor authentication",
    twoFactorOnBadge: "On",
    twoFactorOffBadge: "Off",
    resetTwoFactorButton: "reset two-factor",
    resetTwoFactorTitle: "Reset two-factor authentication?",
    resetTwoFactorSubmitButton: "Reset two-factor",
    resetTwoFactorWarningBody:
      "Their authenticator app and recovery codes stop working, and they are signed out of every "
      + "device and connected app. At their next sign-in they use their password only, and can set "
      + "up two-factor authentication again.",
    confirmItsYouHeading: "Confirm it's you",
    // {{email}} is the signed-in Owner's, DATA.
    signedInAsCaption: "Signed in as {{email}}",
    twoFactorResetMessage: "Two-factor authentication was reset for {{email}}.",
    // Either factor reset whose target is gone (a 404).
    userNotFoundError: "This user was not found. Reload the page.",
    // #1284 — an Owner removes another user's passkeys (#1283 "Users A").
    passkeysField: "Passkeys",
    passkeysNone: "None",
    passkeysRegistered_one: "{{count}} registered",
    passkeysRegistered_other: "{{count}} registered",
    removePasskeysButton: "remove passkeys",
    // {{name}} is the target's display name, else their email, DATA.
    removePasskeysTitle: "Remove {{name}}'s passkeys?",
    removePasskeysSubmitButton: "Remove passkeys",
    removePasskeysWarningBody_one:
      "Remove their passkey. Every session and connected app of this user ends, including their current device.",
    removePasskeysWarningBody_other:
      "Remove all {{count}} passkeys. Every session and connected app of this user ends, including their current device.",
    removePasskeysNote:
      "Their authenticator app and recovery codes stay in place. Reset two-factor authentication is a separate action.",
    passkeysRemovedMessage: "Passkeys removed for {{email}}. Every session and connected app of this user ended.",
    ownPasskeysHint: "Manage your own passkeys in Account / Security.",
  },
  // Expenses screen — category management (a dialog panel: create/deactivate/
  // reactivate) + record/correct expenses, filtered by month and category
  // (Task 23, #182, batch B4 — the last B4 screen). `expenses` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa/dailyEntry/dashboard/water/grades/inventory/
  // products/stock/flocks/settings/users above: es/tl are machine-drafted
  // (#182), pending native review.
  // PLAN CORRECTION (verified by controller): this screen has NO
  // payment-method/category enum. `ExpenseCategory` rows are free-form,
  // admin-created records (createExpenseCategory), not a closed API
  // vocabulary — so category NAMES stay raw DATA everywhere they render (the
  // filter option, the add/edit pickers, the category-list rows, the
  // deactivated-suffix rows) and are never routed through an enums.ts helper.
  // Expense descriptions, notes, dates, amounts, and flock names are the same
  // kind of free-form farm DATA and stay raw too. Money stays on the existing
  // farm-locale `formatMoney` — never `i18n.language` (formattingIndependence
  // guard).
  // Money-decimal validation copy (enterValidAmount/noDecimalPlaces/
  // atMostDecimals/enterAmountGreaterThanZero) duplicates sales/products'
  // near-identical strings but is kept as its OWN local key set here per the
  // task brief — a cross-screen consolidation is a tracked native-pass
  // deferral, not this task's job.
  expenses: {
    intro: "Post farm costs, review the period total, manage categories, and correct the audit trail.",
    ledgerCaption: "Corrections retain provenance",
    contextLabel: "Expense context",
    periodHeading: "Period total",
    ledgerHeading: "Expense ledger",
    wholePeriod: "Whole filtered period, including rows not yet loaded.",
    title: "Expenses",
    addButton: "Add expense",
    detailsDialogTitle: "{{date}} · {{description}}",
    filtersTitle: "Filters",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages (event handlers — see CONTRIBUTING-i18n.md's
    // imperative i18n.t() pattern).
    expenseRecordedMessage: "Expense recorded.",
    expenseCorrectedMessage: "Expense corrected.",
    // 409 rebind (onSaveEdit): someone else corrected this expense while the
    // dialog was open — the panel is rebound to the server's latest values.
    conflictRebindMessage:
      "This expense was changed by someone else — the form now shows the "
      + "latest values; re-apply your correction.",
    categoryCreatedMessage: "Category created.",
    // {{name}} is the category's free-form NAME (DATA), not client copy.
    categoryDeactivatedMessage: "Category \"{{name}}\" deactivated.",
    categoryReactivatedMessage: "Category \"{{name}}\" reactivated.",

    // Amount-parsing validation (toMinorUnits, thrown from the add/edit
    // submit handlers — imperative i18n.t() pattern, same shape as
    // products:enterPriceAsNumber/noDecimalPlaces/atMostDecimals).
    enterValidAmount: "Enter a valid amount.",
    noDecimalPlaces: "This currency has no decimal places.",
    atMostDecimals: "At most {{count}} decimal places for this currency.",
    enterAmountGreaterThanZero: "Enter an amount greater than zero.",

    // Filters
    fromLabel: "From",
    toLabel: "To",
    // Shared by the filter select, the add-form select, and the edit-form
    // select — all three already carry this identical label in source.
    categoryLabel: "Category",
    allCategoriesOption: "All categories",
    hideCategoriesButton: "hide categories",
    manageCategoriesButton: "Manage categories",
    // {{amount}} is formatMoney's already-formatted total — farm-locale DATA,
    // never routed through i18n.language.
    periodTotalLabel: "Total for this period: {{amount}}",

    // Category-management panel
    categoriesHeading: "Expense categories",
    newCategoryButton: "New category",
    newCategoryDialogTitle: "New expense category",
    categoryNameLabel: "Category name",
    addCategoryButton: "Add category",
    // Appended to a deactivated category's free-form NAME (DATA) — shared by
    // the filter option, the category-list row, and the edit-form select.
    deactivatedSuffix: " (deactivated)",
    deactivateButton: "deactivate",
    reactivateButton: "reactivate",
    noCategoriesMessage: "No categories yet — add one above.",

    // Record-expense form
    recordExpenseHeading: "Post an expense",
    dateLabel: "Date", // shared by the add and edit forms
    pickOption: "— pick —",
    descriptionLabel: "Description", // shared by the add and edit forms
    // {{code}} is the loaded/snapshot currency CODE (DATA) — shared by the
    // add form (currency.code) and the edit form (editing.currencyCode).
    amountLabel: "Amount ({{code}})",
    flockOptionalLabel: "Flock (optional)", // shared by the add and edit forms
    noneOption: "— none —",
    // #512 T038 — the correction's row-owned flock could not be resolved by
    // its exact read. The value is held EXACT (never substituted with
    // another flock); retry re-issues the GET only.
    flockUnavailable: "This expense's flock is no longer available.",
    noteOptionalLabel: "Note (optional)", // shared by the add and edit forms
    recordExpenseButton: "Record expense",
    addCategoryFirstMessage: "Add a category first — every expense needs one.",

    // Correct-expense dialog. {{date}}/{{description}} are the expense's own
    // free-form DATA, not client copy.
    correctExpenseDialogTitle: "Correct expense",
    correctExpenseDialogTitleWithExpense: "Correct — {{date}}, {{description}}",
    saveCorrectionButton: "Save correction",

    // Expenses table
    noExpensesMessage: "No expenses recorded yet.",
    noExpensesMatch: "No expenses match these filters.",
    // #679 — offered only when the range is still the default one this
    // screen opens with: "Clear filters" restores that default, so on the
    // default itself the useful move is the wider view instead.
    showAllTimeButton: "Show all time",
    dateHeader: "Date",
    categoryHeader: "Category",
    descriptionHeader: "Description",
    amountHeader: "Amount",
    flockHeader: "Flock",
    noteHeader: "Note",
    correctButton: "correct",
    loadMoreButton: "load more",
  },
  // Customers screen — the customer book: list + create dialog, with an
  // admin-only outstanding-balance column (Task 24, #182, batch B4).
  // `customers` is in TRANSLATED_NAMESPACES, same treatment as
  // nav/numberField/errorBoundary/themeToggle/useConfirm/pwa/dailyEntry/
  // dashboard/water/grades/inventory/products/stock/flocks/settings/users/
  // expenses above: es/tl are machine-drafted (#182), pending native
  // review.
  // No status/enum on this screen — Customer has no closed-vocabulary field,
  // so nothing here routes through enums.ts. Customer name/phone/email/
  // address/note are free-form farm DATA (createCustomer's own fields) and
  // stay raw everywhere they render, including the "—" placeholder for a
  // blank optional field (shared convention across the sweep — see
  // ExpensesPage/UsersPage/FlocksPage, which leave the em dash un-keyed too).
  // Outstanding balances stay on the existing farm-locale `formatMoney` —
  // never `i18n.language` (formattingIndependence guard).
  customers: {
    title: "Customers",
    entitySingular: "Customer",
    newCustomerButton: "New customer", // reused verbatim as the create-dialog title

    // Create-customer dialog
    nameFieldLabel: "Name *",
    phoneFieldLabel: "Phone *",
    emailFieldLabel: "Email",
    addressFieldLabel: "Address",
    noteFieldLabel: "Note",
    addCustomerButton: "Add customer",

    // Edit-customer dialog (#625) — reuses the create dialog's field labels.
    editButton: "edit",
    editCustomerTitle: "Edit {{name}}",

    // Imperative messages (mount-effect .catch callbacks — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern).
    loadCustomersErrorMessage: "Could not load customers.",
    loadBalancesErrorMessage: "Could not load customer balances.",

    // Customers table
    noCustomersMessage: "No customers yet.",
    nameHeader: "Name",
    phoneHeader: "Phone",
    emailHeader: "Email",
    addressHeader: "Address",
    noteHeader: "Note",
    outstandingHeader: "Outstanding",
    loadMoreButton: "load more",
  },
  // Daily-entry history — browse recorded entries with flock/date filters,
  // plus the admin-only adjust/void corrections (Task 27, #182, batch B5 —
  // the last B4-onward records/export screen). `history` is in
  // TRANSLATED_NAMESPACES, same treatment as nav/numberField/errorBoundary/
  // themeToggle/useConfirm/pwa/dailyEntry/dashboard/water/grades/inventory/
  // products/stock/flocks/settings/users/expenses/customers above: es/tl are
  // machine-drafted (#182), pending native review.
  // Entry-status pills (statusCell): DELIBERATELY NOT routed through the
  // shared `enums` status family, even though enums.status already carries
  // Draft/Submitted/Locked/ManagerAdjusted/Voided (Task 4/12) — this screen's
  // bespoke pills predate that helper and keep their OWN display text here
  // (statusVoided/statusAdjusted/statusLocked/statusSubmitted/statusDraft),
  // per the task brief. Text is identical to enums' labels (identity, plus
  // ManagerAdjusted -> "Adjusted"), so this is a naming/ownership choice, not
  // a visible difference — see the `enums` namespace header comment, which
  // already points AT this screen's own "Adjusted" pill as the precedent
  // Dashboard's retrofit matched. lockedAt interpolates the raw lockedAtUtc
  // timestamp (DATA) into the tooltip text (COPY).
  // The nothingToAdjustMessage 409-rebind message interpolates
  // fresh.status.toLowerCase() — lowercasing a raw wire enum value is
  // locale-fragile (only ever reads correctly in English); tracked as a
  // native-pass deferral (#182), not solved by this task (see the code
  // comment at the call site, history/useHistoryAdjust.ts rebindAfterConflict).
  // DATA left raw, never routed through this catalog: entry dates
  // (e.date/adjusting.date), flock/grade names (flockName/gradeName, with
  // their id.slice(0,8) fallback), the "—" placeholder for an entry with no
  // graded lines (same convention as customers/expenses/users/flocks — see
  // the `customers` namespace header comment above), free-form void/adjust
  // reasons (voidReason/adjustReason, shown via the `title` attribute or
  // interpolated verbatim into previouslyAdjusted), and every numeric count
  // (totalEggs/crackedEggs/etc., adjustedFrom's snapshot counts).
  history: {
    contextLabel: "Loaded history context",
    windowLabel: "Window",
    allDates: "All dates",
    loadedRecords: "Loaded records",
    reconciliation: "Reconciliation",
    reconciliationLine: "{{total}} collected − {{cracked}} cracked − {{dirty}} dirty − {{discarded}} discarded = {{sellable}} sellable {{comparison}} {{graded}} graded",
    // Titles. `loadingTitle` is the shorter heading the early-return
    // load-error state uses before the real heading below — a pre-existing
    // inconsistency, preserved verbatim rather than "fixed" as a drive-by
    // (same treatment as grades:loadingTitle/title).
    loadingTitle: "History",
    title: "Daily entry history",

    intro:
      "Submitted and locked entries can be adjusted or voided here — stock "
      + "and the bird ledger follow automatically; eggs already sold never "
      + "move. A reason is always required.",

    // Imperative messages (event handlers / promise callbacks — see
    // CONTRIBUTING-i18n.md's imperative i18n.t() pattern). Several of these
    // are near-duplicate concurrent-conflict copy at different call sites
    // (errText's own 409 branch vs. onVoid's inline 409 branch, and the two
    // "could not reload" variants) — kept as separate, text-preserving keys
    // rather than consolidated, matching the sweep's convention of not
    // drive-by-fixing pre-existing copy drift.
    concurrentConflictMessage:
      "This entry was just changed elsewhere — the list has been reloaded; retry.",
    loadFlocksGradesFailed: "Could not load flocks/grades.",
    loadEntriesFailed: "Could not load entries.",
    conflictRebindMessage:
      "This entry was changed by someone else — the form shows the latest "
      + "values; re-apply your correction.",
    // {{status}} is the RAW wire status, lowercased — see the locale-fragile
    // note in the namespace header comment above.
    nothingToAdjustMessage: "This entry is now {{status}} — nothing left to adjust.",
    // Describes what actually failed HERE: the form's fetch of the winning
    // entry's values. The list is refreshed by the write path and reports its
    // own health separately — this branch never touches it (#469).
    conflictRebindFailedMessage:
      "This entry was changed by someone else, and its latest values could "
      + "not be loaded — close the form and try again.",
    // #394 — an adjustment has no draft state: grading must reconcile
    // EXACTLY to the sellable count (short or over both trigger this),
    // the same rule Daily Entry's submit uses.
    gradesMustReconcileMessage:
      "Graded quantities must equal total eggs minus cracked, dirty, and discarded eggs.",
    entryAdjustedMessage: "Entry adjusted — stock and bird ledger updated to match.",
    // askReason dialog (title / body / confirmLabel). {{date}}/{{flock}} are
    // the entry's own free-form DATA (date string, resolved flock name).
    voidConfirmTitle: "Void the {{date}} entry for {{flock}}?",
    voidConfirmBody:
      "Its egg lots empty and its deaths are reversed. The entry is kept as "
      + "Voided. Refused if any of its eggs were already sold.",
    voidConfirmLabel: "Void entry",
    entryVoidedMessage: "Entry voided — its egg lots were emptied and its deaths reversed.",
    // Says what the CONFLICT was and nothing about the list: whether the
    // refresh landed is the list's own business, and it reports that itself
    // through loadEntriesFailed. Three review rounds came from the previous
    // wording claiming "the list has been reloaded" — a promise the screen
    // could not keep, and every attempt to keep it added machinery (#469).
    voidConflictMessage: "This entry was changed by someone else — check the list and retry.",

    // Filters
    flockLabel: "Flock",
    allFlocksOption: "All flocks",
    fromLabel: "From",
    toLabel: "To",
    // #512 US4 (T045/T051) — a row's OWN flockName came back null (the flock
    // left the caller's tenant/flock scope between reads). Never a raw id or
    // a substituted catalog match.
    rowFlockUnavailable: "This flock is no longer available.",

    // Adjust dialog — title (two shapes: an entry bound vs. the fallback
    // before one is), the "previously adjusted" recap, and the form.
    // #980 — the phone details dialog's title is the RECORD's identity
    // (farm-local date · flock), not the dialog's own name; `compactTitle`
    // keeps it on one line at 390px.
    detailsDialogTitle: "{{date}} · {{flock}}",
    adjustDialogTitle: "Adjust entry",
    adjustDialogTitleWithEntry: "Adjust — {{date}}, {{flock}}",
    // {{total}}/{{mortality}} are the prior snapshot's numeric DATA;
    // {{reason}} is the free-form adjustReason DATA.
    previouslyAdjusted:
      "Previously adjusted (was total {{total}}, mortality {{mortality}} — \"{{reason}}\").",
    // The dialog's two steps, its count labels and its reconciliation chip come
    // from the `dailyEntry` namespace: the correction form IS that screen's
    // form, and a second near-duplicate set here is how the two drifted (this
    // namespace used to say "Deaths" where the capture screen said
    // "Mortality"). Only what is genuinely this dialog's own stays below.
    // Appended to a grade line's free-form NAME (DATA) for a deactivated
    // grade still on the entry — distinct wording from
    // dailyEntry:deactivatedGradeSuffix (" (deactivated)"), preserved
    // verbatim rather than reconciled (not this task's job).
    inactiveGradeSuffix: " (inactive)",
    reasonLabel: "Reason *",
    saveAdjustmentButton: "Save adjustment",

    noEntriesMatch: "No entries match — record one on the Daily entry page.",
    noEntriesMessage: "No entries yet — record one on the Daily entry page.",

    // Entries table
    dateHeader: "Date",
    flockHeader: "Flock",
    statusHeader: "Status",
    totalHeader: "Total",
    lossesHeader: "Losses (cr/di/ds)",
    // #396 — Losses counts cracked/dirty/discarded whatever became of them;
    // this counts only the ones that became stock, per the entry's snapshot.
    // Em dash on a draft: nothing has resolved yet, and 0 would claim "loss".
    conditionHeader: "Condition",
    mortalityHeader: "Mortality",
    gradedHeader: "Graded",
    // Lowercase link-styled row actions, same treatment as
    // sales:edit/water:correctButton/grades:editButton.
    editButton: "edit",
    adjustButton: "adjust",
    voidButton: "void",
    loadMoreButton: "load more",
    // #980 — the phone row's second line. <strong> marks the FIGURES; the
    // words between them, and their order, belong to the translator. `count`
    // is the mortality number and drives the plural; the three interpolated
    // values are the farm-formatted strings (same shape as trendDayTip).
    rowSummary: "<strong>{{total}}</strong> total · <strong>{{losses}}</strong> losses · <strong>{{deaths}}</strong> deaths",
    rowSummary_one: "<strong>{{total}}</strong> total · <strong>{{losses}}</strong> losses · <strong>{{deaths}}</strong> death",

    // Entry-status pills (statusCell) — see the namespace header comment
    // above for why this is a separate vocabulary from enums:status.
    statusVoided: "Voided",
    statusAdjusted: "Adjusted",
    statusLocked: "Locked",
    // {{time}} is the raw lockedAtUtc timestamp (DATA).
    lockedAt: "Locked {{time}}",
    statusSubmitted: "Submitted",
    statusDraft: "Draft",
  },
  // Task 28 (#182, B5) — ReportsPage. `reports` is in TRANSLATED_NAMESPACES,
  // same as `history`/`nav`: es/tl are machine-drafted (#182), pending
  // native review. Production renders for everyone as its own tab; the Money
  // tab (sales/expenses/profit) is admin-gated — isAdmin is checked by the
  // component, not this catalog.
  // DATA left raw, never routed through this catalog: every date
  // (d.date/from/to), every numeric count/total (totalEggs, cracked/dirty/
  // discarded, sellable, deaths, henDays, henDayPct and their period
  // equivalents), the "—" em-dash fallback for a null henDayPct (same
  // convention as customers/expenses/users/flocks/history's raw "—"), the
  // grade-totals and expense-category lists (built from free-form
  // name/quantity DATA via template-literal `.join(", ")`, matching
  // HistoryPage's gradeName-list precedent), and every money string
  // (formatMoney is farm-locale-driven, never keyed off i18n.language —
  // interpolated into the templates below as pre-formatted DATA, same
  // pattern as sales:orderTotal).
  reports: {
    previousPercent_one: "{{value}}% vs previous {{days}} day",
    previousPercent_other: "{{value}}% vs previous {{days}} days",
    previousPoints_one: "{{value}} pp vs previous {{days}} day",
    previousPoints_other: "{{value}} pp vs previous {{days}} days",
    revenueRowLabel: "Revenue",
    // #1296 — individual eggs on the range's confirmed egg lines (QuantityBase);
    // the secondary line is the per-grade split, DATA like the expenses row's.
    eggsSoldRowLabel: "Eggs sold",
    title: "Reports",
    fromLabel: "From",
    toLabel: "To",
    // #1308 — the two tab labels. Help prose and the glossary name the tabs
    // with these same words, per locale (#688).
    productionTab: "Production",
    moneyTab: "Money",

    productionHeading: "Daily production",
    productionCaption: "Raw auditable detail",
    gradeUnit: "eggs",
    dateHeader: "Date",
    eggsHeader: "Eggs",
    lossesHeader: "Losses (cr/di/ds)",
    sellableHeader: "Sellable",
    // #1297 — period rates that follow the Cracked and Dirty grades' saleable
    // setting via the server's FromCounts, so the two always add up to 100.
    sellablePctHeader: "Sellable %",
    lossPctHeader: "Loss %",
    // #396 — cracked/dirty eggs that became stock instead of being written off.
    // "Condition" is the term the specs and glossary already use for those two
    // grades; deliberately NOT "ungraded" (they do carry a grade, shown in the
    // By-grade breakdown on this same screen) and NOT "seconds" (a real seeded
    // grade name, which would make the column and the breakdown disagree).
    conditionHeader: "Condition",
    deathsHeader: "Deaths",
    henDaysHeader: "Hen-days",
    // #780 — the hen-day %'s denominator: the exposure that reported.
    recordedHenDaysHeader: "Recorded",
    ratedEggsHeader: "Rated eggs",
    henDayPctHeader: "Hen-day %",
    // #943 — a hen lays at most one egg a day; above 100% the figure is flagged, never capped.
    henDayOver100: "Above 100%: more eggs were recorded than birds on the ledger. Check the flocks' bird counts.",
    periodRowLabel: "Period",
    gradeTotalsLabel: "Reported grade totals",
    // #1299 — the per-flock breakdown reuses the page's own column words
    // (eggs/sellable/deaths/recorded/rated/hen-day %); only the heading and
    // the two columns this table names differently are new.
    flockHeading: "By flock",
    flockCaption: "Flocks that filed in the range",
    flockHeader: "Flock",
    flockLossesHeader: "Losses",
    // #1299 — the placement date rides under the flock's name (names are not
    // unique); "Placed" is the flocks page's established word (en.ts placedLabel).
    flockPlacedLabel: "Placed",
    // #1308 — {{count}} is the number of flocks that filed in the range; also
    // passed for plural selection and deliberately not rendered (as salesSummary).
    showAllFlocksButton: "Show all ({{count}})",

    moneyHeading: "Money",
    // {{count}} is confirmedCount; {{revenue}}/{{paid}}/{{outstanding}} are
    // pre-formatted formatMoney() strings (DATA).
    // {{confirmed}} / {{voided}} are the farm-locale formatted figures (#650);
    // {{count}} is still passed (confirmedCount / voidedCount) for plural
    // selection and is deliberately not rendered.
    salesSummary:
      "{{confirmed}} confirmed order(s) — revenue {{revenue}}, paid {{paid}}, outstanding {{outstanding}}",
    salesVoidedSuffix: " ({{voided}} voided)",
    expensesRowLabel: "Expenses",
    expensesNone: "none recorded",
    // {{total}} is expenses.grandTotalMinorUnits, pre-formatted (DATA).
    expensesTotalSuffix: " — total {{total}}",
    // #1298 — {{total}} is profit.feedCostMinorUnits, pre-formatted (DATA).
    feedCostPerDozenRowLabel: "Feed cost per dozen",
    feedCostLine: "{{total}} of feed recorded in the range",
    profitRowLabel: "Profit (basic)",
    // <Trans> (not t()) — the only JSX interleaved in this screen's prose is
    // the <strong> around the profit figure, same treatment as
    // account:roleLine. {{revenue}}/{{expenses}}/{{profit}} are pre-formatted
    // formatMoney() strings (DATA); the "−" is U+2212 MINUS SIGN (matching
    // the pre-sweep source), not a hyphen.
    profitLine: "revenue {{revenue}} − expenses {{expenses}} = <strong>{{profit}}</strong>",
    profitFootnote:
      "\"Basic\" profit is confirmed revenue minus recorded expenses — no "
      + "cost-of-goods or inventory valuation.",
  },
  // Task 29 (#182, B5) — AuditPage. `audit` is in TRANSLATED_NAMESPACES, same
  // as `history`/`nav`/`reports`: es/tl are machine-drafted (#182), pending
  // native review. The #93 read-only audit trail (admin). The action/entity
  // table cells and the action filter's option text route through
  // enums:auditAction.*/enums:entityType.* (also translated — see the
  // `enums` header comment below), NOT this namespace. DATA left raw, never
  // routed through this catalog:
  // every timestamp (e.occurredAtUtc), actorEmail, entityId, and the "—"
  // em-dash fallback for a null reason (same convention as
  // customers/expenses/users/flocks/history's raw "—").
  audit: {
    eyebrow: "Read-only record",
    heading: "Audit log",
    intro:
      "Every corrective, destructive, or configuration change — who did it, "
      + "when, and why. Rows are written with the change itself and never "
      + "edited.",
    // #493 — entity-scoped mode (AuditPage read with ?entityId=), reached
    // from a record's own screen via recordHistory.viewHistoryLink. Shown
    // instead of `heading` once the first scoped page has loaded; the
    // entityType comes from the first response row's own entityType field,
    // never from the URL (Gate 2 — no unvalidated display-only param).
    scopedHeading: "{{entityType}} history",
    // Shown instead of scopedHeading before the first scoped page has
    // loaded, or if the entity has zero audit events — deliberately not
    // distinguishing those two cases (Gate 3).
    scopedHeadingFallback: "Record history",
    utcTimestampsCaption: "UTC timestamps",
    scopeRetainedCaption: "Record scope retained when clearing filters",
    previewRecordHistoryLabel: "Preview one record's history",
    // #800 — connected apps (OAuth clients). The app's name is self-chosen and
    // renders as text.
    connectedAppsOnlyLabel: "Only actions through connected apps",
    viaConnectedApp: "via {{app}}",
    unnamedConnectedApp: "an unnamed app",
    selectedConnectedApp: "the selected app",
    showOnlyAppButton: "Show only {{app}}",
    showOnlyThisAppButton: "Show only this app",
    connectedAppPivotCaption: "Showing only actions through {{app}}.",
    entityTypeFilterLabel: "Record type",
    allEntityTypesOption: "All types",
    actionFilterLabel: "Action",
    allActionsOption: "All actions",
    // #745 — the column shows the audit payload as a readable summary where one
    // is available, and falls back to the row's reason. Renamed from
    // reasonHeader; AuditPage.test.tsx's header-marker table names the new key.
    detailsHeader: "Details",
    closeInspector: "Close inspector",
    // Sales-line summaries. The product name and unit come from the payload
    // itself (#747), never a lookup, so a renamed product cannot rewrite history.
    detailsAtList: "at list {{amount}}",
    detailsAtPrice: "at {{amount}}",
    detailsListParen: "(list {{amount}})",
    detailsNoListPrice: "(no list price)",
    // #756 — SalesOrder.Confirm row. Wording matches
    // sales:discountReasonSummary(WithNote) exactly, so the same control is
    // named the same way on both screens (#688).
    detailsDiscountReason: "Discount reason: {{reason}}",
    detailsDiscountReasonWithNote: "Discount reason: {{reason}} ({{note}})",
    // #666 — the date window. Inclusive calendar days over the UTC timestamp,
    // matching this screen's own "When (UTC)" column.
    fromLabel: "From",
    toLabel: "To",
    emptyMessage: "No audit events yet.",
    scopedEmptyMessage: "No audit events for this record yet.",
    // Distinct from emptyMessage on purpose: under an active date range the
    // log is not empty, the window is (INV-4).
    filteredEmptyMessage: "No audit events match these filters.",
    recordTypeEmptyMessage: "No audit events for this record type match these filters.",
    scopedFilteredEmptyMessage: "No audit events for this record match these filters.",
    loadMoreButton: "load more",
  },
  // Task 30 (B5, #182) — ExportPage: the manual-backup screen (#95,
  // admin-only). `export` is in TRANSLATED_NAMESPACES, same as
  // `audit`/`history`: es/tl are machine-drafted (#182), pending native
  // review. CSV column headers and file contents are generated SERVER-side
  // (Cluckwork.Api/Modules/Insights/Export/CsvExport.cs) and are NOT
  // client strings — out of scope here. Only the visible page copy below
  // (headings, buttons, and the dataset picker's own labels) is externalized;
  // the download filenames (`cluckwork-${d}.csv`, "cluckwork-backup.zip")
  // stay raw, unkeyed — they're functional identifiers, not display copy, and
  // changing them would be a download-mechanics change (out of scope).
  export: {
    eyebrow: "Your farm data",
    heading: "Export",
    intro:
      "Download your account's data as CSV files — a manual backup you can "
      + "keep anywhere. Money values are exported in minor units (cents) "
      + "with their currency, exactly as stored.",

    fullBackupHeading: "Full backup",
    fullBackupButton: "Download full backup (zip)",
    fullBackupHint: "One zip with every dataset below plus a manifest of row counts.",
    preparingButton: "Preparing…",

    singleDatasetsHeading: "Single datasets",
    datasetHint: "Select one dataset. The full backup remains available above.",
    datasetLabel: "Dataset",
    downloadCsvButton: "Download CSV",

    // Dataset picker labels — one flat "dataset.<slug>" key per
    // EXPORT_DATASETS member (../api/cluckwork), text IDENTICAL to the raw
    // wire slug (same "value equals the enum member" convention as
    // sales:unit*/method*, en.ts ~L252). Keeps the button's accessible name
    // byte-identical to the pre-sweep raw `{d}` render while routing display
    // through the catalog, as the task brief requires ("a dataset NAME
    // displayed as a picker label is page copy"). A future native-translation
    // pass can replace these with humanized/localized text without touching
    // ExportPage.tsx.
    "dataset.flocks": "flocks",
    "dataset.bird-movements": "bird-movements",
    "dataset.daily-entries": "daily-entries",
    "dataset.daily-entry-grades": "daily-entry-grades",
    "dataset.egg-grades": "egg-grades",
    "dataset.egg-lots": "egg-lots",
    "dataset.customers": "customers",
    "dataset.sales-orders": "sales-orders",
    "dataset.sales-order-items": "sales-order-items",
    "dataset.sales-order-allocations": "sales-order-allocations",
    "dataset.payments": "payments",
    "dataset.inventory-items": "inventory-items",
    "dataset.inventory-lots": "inventory-lots",
    "dataset.inventory-movements": "inventory-movements",
    "dataset.feed-usages": "feed-usages",
    "dataset.water-usages": "water-usages",
    "dataset.expense-categories": "expense-categories",
    "dataset.expenses": "expenses",
    "dataset.egg-inventory-movements": "egg-inventory-movements",
    "dataset.audit-events": "audit-events",
  },
  // Closed-vocabulary labels (#182, Task 4). Consumed ONLY through the typed
  // helpers in enums.ts — never a raw t("enums:status." + value). Keys are FLAT
  // "family.RawValue" strings (keySeparator:false, see index.ts): the suffix is
  // the EXACT wire value the API sends, so the helper's Record can map value →
  // key mechanically and the key is self-documenting. `enums` IS in
  // TRANSLATED_NAMESPACES: es/tl carry machine-drafted enum translations
  // (#182, pending native review).
  // Labels are chosen to be TEXT-PRESERVING on retrofit (Task 5+) — a screen
  // wired to a helper keeps its current text — EXCEPT at two sites the retrofit
  // changes DELIBERATELY (its reviewer must eyeball them):
  //   1. Dashboard's collection row (routes/dashboard/TodayRow.tsx:
  //      `<StatusBadge status={e.status} />`, no label) used to
  //      show a ManagerAdjusted entry RAW; statusLabel (wired in Task 12) now
  //      makes it read "Adjusted" — the text HistoryPage already shows for
  //      that state via its own bespoke `<span className="badge
  //      badge-warn">Adjusted</span>` (history/HistoryLedgers.tsx statusCell), NOT a
  //      StatusBadge label.
  //   2. UsersPage.tsx role table cell renders raw `{u.role}` = "ReadOnly";
  //      roleLabel makes it read "Read-only" (matching the picker option).
  // Payment method and sale unit are intentionally absent — they already live
  // in the `sales` namespace (sales:method*/unit*, which carries its own
  // es/tl). `enums` is in TRANSLATED_NAMESPACES too (#182, pending native
  // review), so duplicating them here is no longer needed to avoid an
  // English-only regression — it would just be a redundant second copy of
  // the same vocabulary.
  enums: {
    // status — StatusBadge's STATUS_VALUES vocabulary. Identity except
    // ManagerAdjusted, whose pill reads "Adjusted".
    "status.Active": "Active",
    "status.Inactive": "Inactive",
    "status.Draft": "Draft",
    "status.Submitted": "Submitted",
    "status.Locked": "Locked",
    "status.ManagerAdjusted": "Adjusted",
    "status.Voided": "Voided",
    "status.Confirmed": "Confirmed",
    "status.Shipped": "Shipped",
    "status.Invoiced": "Invoiced",
    "status.Cancelled": "Cancelled",
    "status.Depleted": "Depleted",
    "status.Archived": "Archived",

    // role (UsersPage) — Roles.Assignable + Worker. "ReadOnly" labelled
    // "Read-only" (matches the picker option); the raw u.role table column and
    // the picker's "Admin (owner)" hint are noted in the report as retrofit
    // discrepancies.
    "role.Worker": "Worker",
    "role.Admin": "Admin",
    "role.Manager": "Manager",
    "role.Sales": "Sales",
    "role.ReadOnly": "Read-only",

    // discount reason (SalesPage confirm dialog) — DiscountReasonCode.
    "discountReason.Volume": "Volume",
    "discountReason.DamagedStock": "Damaged stock",
    "discountReason.LongStandingCustomer": "Long-standing customer",
    "discountReason.ManagerApproved": "Manager approved",
    "discountReason.Other": "Other",

    // list price basis (SalesPage) — ListPriceBasis. Two labels for four
    // values: NotComparable shares ProductUnpriced's, and Recorded never
    // reaches a screen. See LIST_PRICE_BASIS_KEYS.
    "listPriceBasis.Recorded": "List price recorded",
    "listPriceBasis.ProductUnpriced": "No list price",
    "listPriceBasis.PreDating": "List price not recorded",

    // water source (WaterPage picker) — WaterSource enum.
    "waterSource.Well": "Well",
    "waterSource.Municipal": "Municipal",
    "waterSource.Tank": "Tank",
    "waterSource.Other": "Other",

    // water unit (WaterPage picker) — WaterUsage.AllowedUnits, a fixed 2-value
    // set. Labels are the unit symbols, unchanged.
    "waterUnit.L": "L",
    "waterUnit.gal": "gal",

    // grade type (GradesPage picker) — EggGradeType enum.
    "gradeType.Size": "Size",
    "gradeType.Quality": "Quality",
    "gradeType.Custom": "Custom",

    // inventory category (InventoryPage picker) — InventoryCategory enum.
    // "EquipmentPart" kept as one word to match current display.
    "inventoryCategory.Feed": "Feed",
    "inventoryCategory.Supplement": "Supplement",
    "inventoryCategory.Additive": "Additive",
    "inventoryCategory.Medication": "Medication",
    "inventoryCategory.Vaccine": "Vaccine",
    "inventoryCategory.Packaging": "Packaging",
    "inventoryCategory.Bedding": "Bedding",
    "inventoryCategory.Sanitation": "Sanitation",
    "inventoryCategory.EquipmentPart": "EquipmentPart",
    "inventoryCategory.Other": "Other",

    // inventory movement type (InventoryPage ledger) — InventoryMovementType
    // enum. The ledger shows the raw server value, so the full enum is covered
    // (the adjust picker only offers Adjustment/Discard).
    "inventoryMovement.Purchase": "Purchase",
    "inventoryMovement.Usage": "Usage",
    "inventoryMovement.Adjustment": "Adjustment",
    "inventoryMovement.Discard": "Discard",

    // flock (bird) movement type (FlocksPage ledger) — BirdMovementType enum.
    // Mortality is system-generated (from daily-entry deaths); the record picker
    // only offers Cull/Adjustment.
    "flockMovement.Mortality": "Mortality",
    "flockMovement.Cull": "Cull",
    "flockMovement.Adjustment": "Adjustment",

    // egg stock movement type (StockPage lot ledger) — EggMovementType enum.
    // "InternalUse" kept as one word to match current display.
    "stockMovement.Production": "Production",
    "stockMovement.Sale": "Sale",
    "stockMovement.Adjustment": "Adjustment",
    "stockMovement.Discard": "Discard",
    "stockMovement.InternalUse": "InternalUse",
    "stockMovement.Transfer": "Transfer",
    "stockMovement.Reconciliation": "Reconciliation",
    "stockMovement.Void": "Void",

    // unit system (SettingsPage picker) — UnitSystem enum.
    "unitSystem.Metric": "Metric",
    "unitSystem.Imperial": "Imperial",

    // worker sale-allocation policy (SettingsPage picker) — #612
    // WorkerSaleAllocationPolicy enum.
    "workerSaleAllocationPolicy.AssignedFlocksOnly": "Assigned flocks only",
    "workerSaleAllocationPolicy.AllFarmFlocks": "All farm flocks",

    // weekday (SettingsPage week-start picker) — standalone day-name labels.
    "weekday.Sunday": "Sunday",
    "weekday.Monday": "Monday",
    "weekday.Tuesday": "Tuesday",
    "weekday.Wednesday": "Wednesday",
    "weekday.Thursday": "Thursday",
    "weekday.Friday": "Friday",
    "weekday.Saturday": "Saturday",

    // audit action (AuditPage filter/table) — AuditEvent.action, a server
    // "Entity.Verb" capture-point code (#182, Task 29). Flat
    // "auditAction.Entity.Verb" keys: keySeparator:false treats the whole
    // dotted code as ONE literal key segment, so e.g. "DailyEntry.Adjust"
    // becomes the key "auditAction.DailyEntry.Adjust", not a nested path.
    "auditAction.DailyEntry.Adjust": "Daily entry adjusted",
    "auditAction.DailyEntry.Void": "Daily entry voided",
    "auditAction.SalesOrder.Void": "Sales order voided",
    "auditAction.Payment.Void": "Payment voided",
    "auditAction.Expense.Adjust": "Expense adjusted",
    "auditAction.ExpenseCategory.Update": "Expense category updated",
    "auditAction.InventoryItem.Adjust": "Inventory item adjusted",
    "auditAction.WaterUsage.Correct": "Water usage corrected",
    "auditAction.Flock.BirdMovement": "Bird movement recorded",
    "auditAction.Flock.Update": "Flock updated",
    "auditAction.Flock.Deplete": "Flock depleted",
    "auditAction.Flock.Archive": "Flock archived",
    "auditAction.Flock.Reactivate": "Flock reactivated",
    "auditAction.EggGrade.Update": "Egg grade updated",
    "auditAction.EggGrade.Activate": "Egg grade activated",
    "auditAction.EggGrade.Deactivate": "Egg grade deactivated",
    "auditAction.User.Create": "User created",
    "auditAction.User.Update": "User updated",
    "auditAction.User.PasswordSet": "Password set",
    "auditAction.User.PasswordChanged": "Password changed",
    "auditAction.User.BreakGlassReset": "Break-glass reset",
    "auditAction.User.RecoveryCodeUsed": "Recovery code used",
    "auditAction.User.TwoFactorDisabled": "Two-factor authentication turned off",
    "auditAction.User.TwoFactorReset": "Two-factor authentication reset",
    "auditAction.User.TwoFactorEnabled": "Two-factor authentication turned on",
    "auditAction.User.RecoveryCodesRegenerated": "Recovery codes regenerated",
    "auditAction.User.PasskeyRegistered": "Passkey added",
    "auditAction.User.PasskeyRenamed": "Passkey renamed",
    "auditAction.User.PasskeyRemoved": "Passkey removed",
    "auditAction.User.PasskeysRemovedByOwner": "Passkeys removed by an Owner",
    "auditAction.User.PasskeysCleared": "Passkeys cleared by the operator",
    "auditAction.User.RoleChanged": "Role changed",
    "auditAction.User.EmailChanged": "Login email changed",
    "auditAction.User.Disabled": "User disabled",
    "auditAction.User.Enabled": "User enabled",
    "auditAction.User.FlockAssign": "Flock assigned to user",
    "auditAction.User.FlockUnassign": "Flock unassigned from user",
    "auditAction.User.AppConnected": "App connected",
    "auditAction.User.AppReconnected": "App reconnected",
    "auditAction.User.AppDisconnected": "App disconnected",
    "auditAction.Account.Export": "Data exported",
    "auditAction.Account.SetLogo": "Farm logo set",
    "auditAction.Account.RemoveLogo": "Farm logo removed",
    "auditAction.Account.SetBanner": "Farm banner set",
    "auditAction.Account.RemoveBanner": "Farm banner removed",
    "auditAction.Account.UpdateSettings": "Farm settings updated",
    "auditAction.Account.Suspend": "Farm suspended",
    "auditAction.Account.Reactivate": "Farm reactivated",
    "auditAction.Account.Provisioned": "Farm provisioned",
    "auditAction.Account.Rename": "Farm code changed",
    "auditAction.Product.Create": "Product created",
    "auditAction.Product.Update": "Product updated",
    "auditAction.Product.Activate": "Product activated",
    "auditAction.Product.Deactivate": "Product deactivated",
    "auditAction.EggUnitConversion.Update": "Egg unit conversion updated",
    "auditAction.EggLot.Movement": "Stock written off / recounted",
    "auditAction.Flock.Create": "Flock created",
    "auditAction.DailyEntry.Create": "Daily entry created",
    "auditAction.DailyEntry.Update": "Daily entry draft edited",
    "auditAction.DailyEntry.Submit": "Daily entry submitted",
    "auditAction.SalesOrder.AddItem": "Order line added",
    "auditAction.SalesOrder.UpdateItem": "Order line changed",
    "auditAction.SalesOrder.RemoveItem": "Order line removed",
    "auditAction.SalesOrder.Create": "Sales order created",
    "auditAction.SalesOrder.Confirm": "Sales order confirmed",
    "auditAction.SalesOrder.Cancel": "Sales order cancelled",
    "auditAction.Expense.Create": "Expense created",
    "auditAction.FeedUsage.Create": "Feed recorded",
    "auditAction.WaterUsage.Create": "Water recorded",
    "auditAction.InventoryItem.Purchase": "Purchase recorded",
    "auditAction.EggGrade.Create": "Egg grade created",
    "auditAction.Customer.Create": "Customer created",
    "auditAction.Customer.Update": "Customer updated",

    // entity type (AuditPage table entity cell) — AuditEvent.entityType.
    "entityType.Account": "Account",
    "entityType.Customer": "Customer",
    "entityType.DailyEntry": "Daily entry",
    "entityType.EggGrade": "Egg grade",
    "entityType.EggLot": "Egg lot",
    "entityType.EggUnitConversion": "Egg unit conversion",
    "entityType.Expense": "Expense",
    "entityType.ExpenseCategory": "Expense category",
    "entityType.FarmLogo": "Farm logo",
    "entityType.FeedUsage": "Feed usage",
    "entityType.Flock": "Flock",
    "entityType.InventoryItem": "Inventory item",
    "entityType.Payment": "Payment",
    "entityType.Product": "Product",
    "entityType.SalesOrder": "Sales order",
    "entityType.User": "User",
    "entityType.WaterUsage": "Water usage",
  },

  // Task 32 (B6a, #182): HelpPage prose, getting-around through mistakes
  // (INCLUDING the "Fixing mistakes" table). The glossary table (h3
  // id="glossary") is deliberately NOT here yet — Task 33 (B6b) owns it; see
  // HelpPage.tsx's scope comment. <Trans> keys use NAMED tags (<strong>,
  // <em>) matching the components map at each call site, never numbered
  // <0>/<1>. toc* keys are the contents-rail labels — the rail's `id`s stay
  // hardcoded in HelpPage.tsx (they drive the scroll-spy + <h3 id> anchors).
  help: {
    eyebrow: "User guide",
    heading: "Help",
    lead: "How Cluckwork works, screen by screen — and how to undo mistakes.",
    contentsAriaLabel: "Help contents",
    contentsEyebrow: "Contents",
    // #657 — search, the contents rail and glossary.
    searchLabel: "Search the guide",
    searchPlaceholder: "Type a term or a topic",
    searchClear: "Clear search",
    searchMatches: "Matches for “{{query}}”: {{sections}} in the guide, {{terms}} in the glossary.",
    searchNoMatches: "Nothing matches “{{query}}”.",
    searchShortcutHint: "Press / to search",
    openScreen: "Open {{screen}}",
    glossaryJumpAriaLabel: "Glossary groups",

    glossaryGroupGettingAround: "Getting around",
    glossaryGroupSigningIn: "Signing in & who can do what",
    glossaryGroupFlocksEntry: "Flocks & daily entry",
    glossaryGroupEggsStock: "Eggs, grades & stock",
    glossaryGroupSalesMoney: "Sales & money",
    glossaryGroupSupplies: "Feed, water & supplies",
    glossaryGroupFarm: "Farm settings & branding",

    // Contents-rail labels (TOC array, 2nd element), in the order of the <h3
    // id=...> sections in HelpPage.tsx. tocGlossary is the rail's link text
    // only; the glossary section itself is near the end of this block.
    tocGettingAround: "Getting around",
    tocDashboard: "Dashboard",
    tocSigningIn: "Signing in",
    tocDailyLoop: "The daily loop",
    tocRoles: "Who can do what",
    tocDialogs: "Adding & correcting",
    tocDailyEntry: "Daily entry",
    tocFlocks: "Flocks & birds",
    tocGrades: "Egg grades",
    tocProducts: "Products",
    tocStock: "Stock",
    tocInventory: "Supplies & inventory",
    tocFeed: "Feed",
    tocWater: "Water",
    tocSales: "Customers & sales",
    tocReports: "Reports",
    tocExpenses: "Expenses",
    tocHistory: "History",
    tocAudit: "Audit log",
    tocExport: "Export & backup",
    tocFarmSettings: "Farm settings",
    tocFarmPalette: "Farm palette",
    tocAccount: "Your account",
    tocInstall: "Install on a phone",
    tocMistakes: "Fixing mistakes",
    tocGlossary: "Glossary",

    // Getting around
    gettingAroundHeading: "Getting around",
    gettingAroundSidebar:
      "On a computer, every screen sits in the <strong>sidebar</strong> on the left, grouped by job.",
    gettingAroundTabs:
      "On a phone, Dashboard is the first of four <strong>bottom tabs</strong>. Your role decides which three "
      + "follow. Workers also see Daily entry. Sales users see Sales. Open <strong>More</strong> for the other screens.",
    gettingAroundInspector:
      "On setup lists, select a row to see its details below the table. On a phone, its actions are in this inspector. Use <strong>Close inspector</strong> or Escape to return to the full list. Focus returns to that row.",
    gettingAroundPageLoading:
      "The first time you open a screen after starting or updating Cluckwork, a brief page-loading "
      + "message may appear. Navigation stays available while you wait.",
    gettingAroundErrorScreen:
      "<strong>\"Something went wrong\"</strong> means the app caught an error instead of leaving you on "
      + "a blank page. Anything you already saved is safe. Anything you were still typing, you may need to "
      + "enter again. Tap <strong>Reload</strong>, or <strong>Back to the dashboard</strong>, and try "
      + "again. If it keeps happening, open \"Error details\" and send a screenshot.",
    gettingAroundWhereMessagesAppear:
      "A message about something that failed appears <strong>where the work is</strong>. A pop-up form's "
      + "failure appears inside that form, next to the fields it is about, so a form that refuses to save "
      + "always tells you why without closing. A failure on the screen itself, such as a list that would "
      + "not load, appears on the screen behind. Closing the form drops its message, because that attempt "
      + "is over. Anything the screen itself reported stays put.",
    // #512 — the shared searchable pickers (flock/customer name fields). The
    // three highlighted words (Load more, Retry, Unavailable) are the
    // picker's OWN catalog vocabulary (namedEntityPicker) — quoted here, not
    // paraphrased, so this guidance can never drift from what the control
    // actually says.
    gettingAroundSearchablePicker:
      "Flock and customer name fields are <strong>searchable pickers</strong>: type to search, use the arrow "
      + "keys or a pointer to look through results, and press <strong>Enter</strong> or click a result to pick "
      + "it. Typing just explores — your previous choice stays in effect until you pick a new one or press "
      + "<strong>Escape</strong> to cancel. A long list shows <strong>Load more</strong>; a search or Load "
      + "more that fails shows <strong>Retry</strong>. If a remembered or linked name can no longer be found, "
      + "the field shows <strong>Unavailable</strong> with Retry.",

    // Dashboard (#654) — the landing screen's three questions.
    dashboardHeading: "Dashboard",
    dashboardTiles:
      "<strong>Morning collection</strong> shows progress and one row per active flock, with <strong>No "
      + "entry</strong> rows first. Use <strong>Record</strong> for a missing entry or "
      + "<strong>Continue</strong> for a draft. The list is paged inside the panel, six houses a page on a "
      + "phone and eight on a wider screen, so every house is reachable without leaving the Dashboard. The "
      + "progress bar and the houses-in count above it cover every house, not just the page on screen. The "
      + "morning brief combines missing houses with today's total, including drafts.",
    dashboardTrend:
      "<strong>Lay rate</strong> plots eggs per day from the production report, with <strong>hen-day "
      + "%</strong> for the chosen window and how it moved against the window of the same length before it. "
      + "Point at a bar, or tab into the chart and use the arrow keys, to read that day on its own. A day "
      + "the farm submitted with no eggs keeps a mark on the baseline. A day nobody submitted is an empty "
      + "slot reading <strong>No entry</strong>. A day only some flocks submitted is drawn hatched, because "
      + "its total is the least the farm produced rather than what it produced. <strong>Peak</strong> and "
      + "<strong>Avg</strong> come only from the days every flock recorded. When no day in the window is "
      + "fully recorded, Peak scales to the largest partial day instead and says \"partial days only\". "
      + "Hen-day % divides by the hen-days of the flocks that recorded, so a flock that forgets lowers what "
      + "the figure is measured over, never the rate itself. <strong>Range</strong> chooses the window. "
      + "Pick the last 7 or 14 finished days, or <strong>Custom range…</strong> with <strong>From</strong>, "
      + "<strong>To</strong> and <strong>Apply</strong> for any span up to 14 days. This card always draws "
      + "one bar per day, so it refuses a longer range in the form rather than redrawing at a coarser "
      + "scale, and it remembers your choice on this device. The window always ends yesterday or earlier "
      + "and counts <strong>submitted days only</strong>. A day still in Draft reads as No entry until it "
      + "is submitted, unlike Reports, where the range may reach today. Choose <strong>All flocks</strong> "
      + "or a single flock above the chart to scope the whole card to that flock, including bars, "
      + "completeness, Avg and both hen-day periods. With only one accessible flock its name shows without "
      + "a picker. <strong>Expand</strong> opens the same chart on a full screen, where <strong>Range</strong> "
      + "offers the last 30 finished days or a <strong>Custom range…</strong> of up to 365. A map of the whole "
      + "range sits above the bars with a box marking the days on screen: scroll or swipe the bars to move "
      + "it, or press the map to jump there. A range that fits on screen fills the chart; a longer one "
      + "scrolls, with the newest day at the right edge. <strong>Back to dashboard</strong> or Escape closes "
      + "it, and the card's own window is unchanged.",
    dashboardOrders: "<strong>Recent orders</strong> shows each customer, amount and status, with the first line’s quantity and current grade name, five orders a page. Paging forward fetches the next five, so the total appears once the last page arrives. +N counts additional lines. Renaming a grade also changes its name here on old orders; an unavailable grade leaves the quantity alone.",
    dashboardStock: "<strong>Available stock</strong> shows the total and a <strong>stacked bar</strong> of its grade composition, followed by a <strong>Grade</strong>, <strong>Count</strong> and <strong>Share</strong> table. Hover or focus a row to highlight it. Restricted eggs are listed separately. These are the same available counts as Stock.",

    // Signing in
    signingInHeading: "Signing in",
    signingInBasic:
      "Sign in with your <strong>farm code</strong>, then the email and password your administrator "
      + "set up. A wrong password just says <strong>Invalid email or password</strong> — try again.",
    signingInRateLimit:
      "Cluckwork <strong>limits</strong> sign-in attempts from the same place, to slow down password "
      + "guessing. After too many tries in a few minutes you'll see <strong>\"Too many sign-in "
      + "attempts\"</strong>. Nothing is broken. Wait a few minutes and try again. Being <em>signed in</em> "
      + "already is never affected.",
    signingInAccountLock:
      "Separately, too many wrong passwords for <em>one account</em> briefly lock <em>that</em> account. While "
      + "it is locked, even the correct password still says <strong>Invalid email or password</strong>. "
      + "Wait up to about 15 minutes and try again.",
    signingInSecondFactor:
      "<strong>Two-factor authentication.</strong> When it is on for your account, a correct password is only "
      + "the first step. Cluckwork then asks for the 6-digit <strong>authenticator code</strong> from the app on "
      + "your phone. Without your phone, enter one of your <strong>recovery codes</strong> instead; each one works "
      + "once. Enter the code within about 5 minutes: after that, submitting it sends you back to sign in again. Wrong codes count toward "
      + "the same brief account lock as wrong passwords.",
    // #1285 — passkey sign-in, autofill and the passkey at the second step.
    signingInPasskey:
      "<strong>Passkeys.</strong> Choose <strong>Sign in with a passkey</strong>, or pick a passkey your browser "
      + "offers in the Email field. You can leave the farm code blank: the passkey says which farm it belongs to, "
      + "and this device then remembers that farm. If a farm code is in the field, the passkey must belong to that "
      + "farm. When you have a passkey, a correct password is only the first step: finish with <strong>Use a "
      + "passkey</strong>, or with an authenticator code if you also have the app. If many passkey requests come "
      + "from your network in a short time, the passkey button is off for a few minutes; your password still works. "
      + "Where passkeys are off at this web address, the sign-in page offers none. "
      + "When passkeys are on and your browser can create one, a user with no passkey sees a one-time suggestion "
      + "in this browser after a password sign-in (after any forced password change, unless they are an Owner who "
      + "already sees the Owner-requirement notice) with <strong>Create passkey</strong> and <strong>Not now</strong>.",
    signingInPersistence:
      "Your sign-in is kept in your browser securely and stays active as you work, across reloads and "
      + "with the app open in <strong>several tabs</strong> at once. After the app is "
      + "<strong>updated</strong> you may be asked to sign in once more. That is expected.",
    // #532 — each farm owns a distinct refresh cookie. A tab remembers its
    // non-secret farm selector across reloads; a fresh tab cannot guess when
    // several farms are present, so it returns to login instead.
    signingInMultiTabResync:
      "Each farm keeps its own secure session in this browser, so farms open in different "
      + "<strong>tabs</strong> no longer replace one another. A tab remembers its farm across reloads. A "
      + "tab with no remembered farm that finds several sessions returns to sign-in rather than guessing. "
      + "Choose the farm code and sign in. The sign-in page also remembers farm codes you have signed in "
      + "with on this device and offers them as a picker, and a ?farm= link prefills the field. Each "
      + "remembered farm can be removed from that list with its Forget control. Doing so clears neither "
      + "another farm's session nor any other preference on this device.",
    // #283 — first-run provisioning: no default credential ever ships with
    // the app, so the very first sign-in always starts from a printed
    // one-time password.
    signingInFirstRun:
      "<strong>First sign-in on a brand-new farm.</strong> There is no default password. An operator runs "
      + "a one-time setup command that prints a temporary password and the farm code. Sign in with both and "
      + "you land on a <strong>Set your password</strong> screen instead of the normal app. Nothing else "
      + "works until you pick your own password there. This is separate from an ordinary <em>Change "
      + "password</em>. Until that setup step has been run, trying to sign in says so and points you at "
      + "whoever administers the server, rather than claiming your details were wrong.",
    // #308/#356/#360 — deliberately does NOT mention "grant"/"token" —
    // that's internal mechanism, not user-facing language.
    signingInStepUp:
      "Some actions on the <strong>Users</strong> screen ask you to confirm it's you right there in the dialog: "
      + "creating any user, resetting any user's password, changing any user's role, "
      + "changing a login email, disabling a user, re-enabling a user, resetting a user's two-factor authentication, removing a user's passkeys, "
      + "assigning a worker to a flock, and "
      + "removing a worker's flock assignment. This confirms it's really you before "
      + "handing out access or cutting someone else's off. Display-name changes do not ask again. "
      + "If you have a passkey and passkeys can be used at this web address, the dialog shows \"Use your passkey to confirm this action.\" above the action's button (and offers <strong>Use password and authenticator code</strong> if you also have an authenticator app). "
      + "When two-factor authentication is on without a passkey, these actions, <strong>Allow</strong> for a "
      + "connected app and <strong>Change password</strong> ask for your password and an <strong>Authenticator code or recovery "
      + "code</strong>. Each code works once, so for a second action straight after, wait for the next code. "
      + "With neither factor, they ask for your current password alone; where a passkey cannot be used, a passkey-only user sees a warning and the action button stays disabled. "
      + "Under <strong>Account</strong> › <strong>Security</strong>, <strong>Set up</strong>, "
      + "<strong>Replace authenticator app</strong>, <strong>Regenerate</strong>, <strong>Turn off</strong>, "
      + "<strong>Add passkey</strong> and a passkey's <strong>Remove</strong> each use the same confirmation.",
    signingInAppAddress:
      "<strong>Connecting an AI app.</strong> To connect a compatible AI app, add Cluckwork in the app with "
      + "this address: <code>{{address}}</code>. The app opens Cluckwork in your browser; sign in if asked. "
      + "Check what it asks for, type <strong>Your current password</strong> and choose <strong>Allow</strong>. "
      + "Cluckwork gives you no client ID or secret to copy, because compatible apps set up their own sign-in. "
      + "An app that requires a client secret cannot connect.",
    // Vendor menu names are copied from each vendor's own documentation and kept
    // in English in every locale, because those apps show them in English.
    signingInAppClaude:
      "<strong>Claude</strong> (claude.ai and the Claude desktop app). Go to <strong>Customize › "
      + "Connectors</strong>, choose <strong>Add custom connector</strong>, paste the address and choose "
      + "<strong>Add</strong>. On a Team or Enterprise plan, a Claude organization Owner adds it under "
      + "<strong>Organization settings › Connectors</strong>, and you choose <strong>Connect</strong> on it "
      + "under <strong>Customize › Connectors</strong>. The Free plan allows one custom connector. Claude "
      + "connects from Anthropic's servers, so this address must be reachable from the internet.",
    signingInAppClaudeCode:
      "<strong>Claude Code.</strong> Run <code>claude mcp add --transport http cluckwork {{address}}</code>, "
      + "then run <code>claude mcp login cluckwork</code>, or type <code>/mcp</code> in Claude Code, and sign in "
      + "through the browser that opens. Claude Code runs on your computer, so the address only has to be reachable "
      + "from it.",
    signingInConnectApp:
      "<strong>Connecting an app.</strong> An outside app, such as an AI assistant, can ask to act as you. "
      + "Cluckwork shows what it asks for, from <strong>Read farm data</strong>, <strong>Record daily "
      + "entries</strong>, <strong>Submit daily entries</strong>, <strong>Record farm operations</strong> and "
      + "<strong>Record expenses</strong>, each with a checkbox. Untick any you don't want to allow, <strong>Read "
      + "farm data</strong> included, then choose <strong>Allow</strong> after typing <strong>Your current "
      + "password</strong>. With nothing ticked, only <strong>Cancel</strong> is left. It can never do more than "
      + "your own role: a permission your role cannot use is marked <strong>Not allowed for your role</strong> and "
      + "has no checkbox. When an app connects again, what you allowed before starts ticked and the rest is marked "
      + "<strong>New</strong>, and your password is asked every time. Unticking a permission does not take it from "
      + "an earlier connection: to remove it, choose <strong>Disconnect</strong> in <strong>Account</strong> › "
      + "<strong>Connected apps</strong>, then connect the app again. The app chose its own name, so allow it only "
      + "if you just started connecting it. <strong>Details</strong> has the longer explanation.",
    // #799 — control names match the connectedApps and nav catalogs (#688).
    signingInConnectedApps:
      "<strong>Connected apps.</strong> <strong>Account</strong> lists every app you allowed to act as you, with "
      + "what it can do and when it was connected and last used. <strong>Disconnect</strong> stops it on its next "
      + "request, for every connection you approved for it; to use it again, connect it again with your password. "
      + "What it can do covers all those connections, so connecting it again with fewer permissions does not "
      + "shrink it. An app unused for 30 days is marked. "
      + "The Owner sees every app on the farm under <strong>Setup</strong> › <strong>Connected apps</strong>, can "
      + "filter by <strong>Person</strong>, and can disconnect any of them, which does less than disabling the person. "
      + "Turning off <strong>Allow connected apps</strong> at the top of that page stops every app and any new "
      + "connection until the Owner turns it back on; nothing is disconnected.",
    signingInAppTools:
      "<strong>What a connected AI app can do.</strong> It can do only what your role and your permissions both "
      + "allow. With <strong>Read farm data</strong>, every role can read flocks, stock, egg lots and their "
      + "movements, and daily entries (<code>cluckwork_list_flocks</code>, <code>cluckwork_read_stock</code>, "
      + "<code>cluckwork_list_egg_lots</code>, <code>cluckwork_list_egg_lot_movements</code>, "
      + "<code>cluckwork_list_daily_entries</code>). Every role but <strong>Read-only</strong> can read customers "
      + "and sales orders (<code>cluckwork_list_customers</code>, <code>cluckwork_list_sales_orders</code>). Only "
      + "<strong>Admin</strong>, <strong>Manager</strong> and <strong>Sales</strong> see what is owed and paid "
      + "(<code>cluckwork_list_order_payments</code>, <code>cluckwork_list_customer_balances</code>). With "
      + "<strong>Record daily entries</strong>, <strong>Admin</strong>, <strong>Manager</strong> and "
      + "<strong>Worker</strong> can record a flock's day (<code>cluckwork_record_daily_entry</code>). With "
      + "<strong>Submit daily entries</strong>, the same roles can submit a draft, which puts its eggs in stock "
      + "(<code>cluckwork_submit_daily_entry</code>). With <strong>Record farm operations</strong>, they can "
      + "record feed use, water use and inventory purchases (<code>cluckwork_record_feed_usage</code>, "
      + "<code>cluckwork_record_water_usage</code>, <code>cluckwork_record_inventory_purchase</code>). With "
      + "<strong>Record expenses</strong>, only <strong>Admin</strong> and <strong>Manager</strong> can record an "
      + "expense (<code>cluckwork_record_expense</code>). A worker with assigned flocks gets only those flocks.",
    signingInAppLimits:
      "<strong>What an AI app records and sees.</strong> An entry from an app starts as a "
      + "<strong>Draft</strong>. Its eggs reach stock when a person opens it in <strong>Daily entry</strong> and "
      + "presses <strong>Submit day</strong>, or when an app allowed to <strong>Submit daily entries</strong> "
      + "submits it. Recording the same flock and day again changes the draft. Feed use, water use, purchases and "
      + "expenses have no draft: they count at once, as they do in the app. The app is told where each one is "
      + "corrected. An <strong>Admin</strong> or <strong>Manager</strong> uses <strong>Correct stock</strong> on "
      + "<strong>Inventory</strong> for feed and purchases, <strong>correct</strong> on <strong>Water</strong> or "
      + "<strong>Expenses</strong>, and <strong>adjust</strong> or <strong>void</strong> on "
      + "<strong>History</strong> for a submitted entry. Each recording carries an idempotency key, a label the "
      + "app picks, so resending it within 48 hours of success saves nothing twice. An older resend runs again, so "
      + "check the record first. The app reads at most 100 rows at a time. It never sees free-text notes, "
      + "descriptions, payment references, written reasons or contact details, because anyone could type "
      + "instructions for an AI there. Notes and descriptions it sends are saved, but never shown back to it.",
    signingInAppRefused:
      "<strong>When an AI app is refused.</strong> While <strong>Allow connected apps</strong> is off, apps get "
      + "<strong>Connected apps are off</strong> and work again once it is back on. After <strong>Disconnect</strong>, "
      + "a password change or reset, or a change to your email or role, the app leaves <strong>Connected "
      + "apps</strong> and must connect again with your password. A tool your role does not allow stays "
      + "hidden. For a permission you did not allow, such as <strong>Submit daily entries</strong>, connect again "
      + "and tick it; it is marked <strong>New</strong>. Claude Code asks for every permission Cluckwork offers when it connects again, so its setup needs no change.",
    signingInCredentialEpoch:
      "When an administrator resets a password, your existing sign-in can be invalidated immediately. If you "
      + "see a message that your credentials changed, sign in again with your current password.",
    interfaceLanguage:
      "<strong>Interface language.</strong> Everyone can choose the language the interface is shown in "
      + "from <strong>Account → Preferences</strong>. The choices are English, Español and Tagalog. "
      + "Translation is a work in progress. The login and sales screens, error messages, and "
      + "<strong>Account → Preferences</strong> itself are translated today. The rest of the Account "
      + "screen, including the password section, and the rest of the app are being translated screen by "
      + "screen. Until a screen is translated it shows in English, whatever language you picked.",

    // The daily loop
    dailyLoopHeading: "The daily loop",
    dailyLoopChain:
      "Everything in Cluckwork hangs off one chain: you record a <strong>daily entry</strong> for each flock "
      + "(eggs by grade, losses, deaths), you <strong>submit</strong> it, and submitting creates dated "
      + "<strong>egg lots</strong> — that's your sellable <strong>stock</strong>. A <strong>sales "
      + "order</strong> takes from stock when you confirm it, always oldest eggs first. Feed flows the same "
      + "way on the input side: purchases put feed into stock, daily usage draws it down per flock.",
    dailyLoopSummary: "Record entry → submit → egg lots → stock → order → confirm.",

    // Who can do what
    rolesHeading: "Who can do what",
    rolesWorkers:
      "Five kinds of sign-in. <strong>Workers</strong> run the daily loop — record and submit entries, "
      + "receive feed, record feed and water usage, create customers, take orders from draft "
      + "through confirm. A worker can be narrowed to <strong>assigned flocks</strong>: with no assignments "
      + "they can record for any flock; the first assignment restricts them to the listed ones. Workers "
      + "cannot create flocks — that is Owner/Manager administration.",
    rolesManagers:
      "<strong>Managers</strong> do everything workers do, plus operational work that <strong>undoes or "
      + "corrects</strong>: voids, stock and water corrections, creating flocks and flock lifecycle changes, "
      + "culls, the grade/product/item catalogs, expenses, money reports, the audit log, and exports.",
    rolesSalesReadOnly:
      "<strong>Sales</strong> sign-ins handle customers, orders, and <strong>payments</strong> — but no "
      + "production capture and no expenses. <strong>Read-only</strong> sign-ins see stock, history, and "
      + "reports, and can change nothing.",
    rolesAdmin:
      "<strong>Admin (owner)</strong> does everything a manager does and is the only role that manages Farm "
      + "settings, branding, and users: "
      + "creating sign-ins on the <strong>Users</strong> screen (email, password, an optional name, and role) "
      + "and assigning workers to flocks. A user's name can be changed later from the row's <strong>edit</strong> "
      + "action, and the <strong>password</strong> action sets a forgotten password without needing the old "
      + "one. The <strong>role</strong> action promotes or demotes an existing user among the five roles — it "
      + "refuses targeting your own sign-in, and refuses demoting the account's last Admin (owner), so the farm "
      + "can never lock itself out of user administration. Gated user actions ask the signed-in Admin (owner) "
      + "to confirm it's them — with a passkey when they have one and passkeys are on at this web address, "
      + "password and a code when two-factor authentication is on, or current password alone when neither is set up. "
      + "A role change signs the affected sign-in out everywhere on its next request, the same way a "
      + "password reset does. Controls you can't use are hidden, and the server refuses them regardless. "
      + "Select another user's row to find <strong>password</strong>, <strong>change email</strong>, "
      + "<strong>flocks</strong>, <strong>reset two-factor</strong>, <strong>remove passkeys</strong>, and <strong>disable</strong> or <strong>enable</strong> in the panel below "
      + "the table.",
    // #356 — disable/re-enable a colleague's sign-in.
    rolesDisableUser:
      "<strong>Disabling a sign-in</strong> (Users screen, Admin/owner only) cuts off access immediately — "
      + "every one of that person's open sessions ends on its very next request, the same as a role change or "
      + "password reset. A reason is optional, and either way it lands in the audit log. "
      + "<strong>Re-enable</strong> restores their ability to sign in, but never revives the sessions the "
      + "disable ended — they sign in fresh with their existing password. You can't disable your own sign-in, "
      + "and you can't disable the account's last Admin (owner).",
    // #1280 — an Owner resets another user's two-factor authentication.
    rolesResetTwoFactor:
      "<strong>Resetting two-factor authentication</strong> (Users screen, Admin/owner only) is offered for a "
      + "user who has it on, so someone who lost their authenticator app or recovery codes can get back in. "
      + "<strong>reset two-factor</strong> stops their authenticator app and recovery codes working and signs "
      + "them out of every device and connected app. They sign in again with their password only, and can then "
      + "set up two-factor authentication again. You can't reset your own.",
    rolesRemovePasskeys:
      "<strong>Removing a user's passkeys</strong> (Users screen, Admin/owner only) is offered for a user who has "
      + "any. <strong>remove passkeys</strong> removes every passkey they added and signs them out of every device "
      + "and connected app. Their authenticator app and recovery codes stay; resetting two-factor authentication "
      + "is a separate action. You can't remove your own here; use Account › Security.",
    rolesChangeEmail:
      "Owners can replace a user's <strong>login email</strong> immediately from the Users screen. The new "
      + "address is used at the next sign-in, every open session ends, and no confirmation email is sent. "
      + "Changing your own address requires another active Owner so the farm cannot lose its last working Owner.",
    ownPassword:
      "<strong>Your own password.</strong> Anyone, in any role, can change their own password on the "
      + "<strong>Account</strong> screen by entering the current one and a new one (at least 12 characters). "
      + "If you have a passkey and passkeys can be used at this web address, <strong>Change password</strong> "
      + "confirms with your passkey when you submit; if you also have an authenticator app, you can switch "
      + "with <strong>Use an authenticator code</strong> (and back with <strong>Use a passkey</strong>). With "
      + "only an authenticator app, the form asks for a code; if you have only passkeys where passkeys cannot "
      + "be used, a warning explains why and <strong>Change password</strong> stays disabled. "
      + "Changing your own password keeps this device signed in with fresh credentials and ends every "
      + "<em>other</em> open session on its next request. If an admin sets your password instead, every one "
      + "of your open sessions ends on its next request.",

    // Adding & correcting
    dialogsHeading: "Adding & correcting",
    dialogsPopup:
      "Adding and correcting happen in a popup. Look for the <strong>New …</strong> button beside the "
      + "screen's title — new grade, product, customer, flock, item, user, order. Each row's "
      + "<strong>edit</strong> or <strong>correct</strong> link opens the same popup with that row's values "
      + "already filled in.",
    dialogsDrillDowns:
      "Drill-downs work the same way. Open a flock's <strong>birds</strong> ledger to record a cull, an "
      + "inventory item to record a purchase, feed usage, or a stock correction, an order to <strong>record a "
      + "payment</strong>, or a worker's <strong>flocks</strong> to manage their access — the ledger stays "
      + "where it is and the form comes to you.",
    dialogsCancel:
      "<strong>Cancel</strong>, Escape, or a click outside closes the popup, records nothing, and clears "
      + "what you typed — reopen it and you start from a blank form. If a save fails, the popup stays open "
      + "with your values and the reason, so you can fix it and try again — retrying is safe, it never "
      + "records the same thing twice.",
    dialogsModal:
      "While a popup is open the page behind it <strong>waits</strong>: clicks, the Tab key and a screen "
      + "reader all stay inside the form, so nothing behind it can be changed by accident, and Escape closes "
      + "the popup you are working in.",
    dialogsInlineForms:
      "The screens whose whole job is capture keep their form on the page: <strong>Daily entry</strong>, "
      + "<strong>Water</strong>, recording an expense, and adding lines to a draft order. Those you use every "
      + "day — no extra click.",
    dialogsSteppers:
      "Whole-number counts — egg counts, bird counts, sale quantities, eggs per unit — have thumb-sized "
      + "<strong>−</strong> and <strong>+</strong> buttons: tap for one, <strong>hold</strong> to speed up. "
      + "A sale line's quantity never steps below 1, and it is always a <strong>whole number</strong> — "
      + "stepped or typed. Decimals belong in prices, which are typed.",
    dialogsConfirm:
      "<strong>Actions that cannot be undone ask first.</strong> Submitting a day, confirming or cancelling "
      + "an order, depleting or archiving a flock — each one says what is about to happen and waits. The "
      + "keyboard starts on <strong>Cancel</strong>, so pressing Enter by habit never goes through with it. A "
      + "<strong>red</strong> button means the action undoes or retires something: voiding, cancelling a "
      + "draft, depleting, archiving. Submitting a day and confirming an order cannot be taken back either, "
      + "but they are the normal way through the week.",
    dialogsVoidReason:
      "<strong>Voids need a reason.</strong> Voiding a daily entry, a payment, or a confirmed order asks the "
      + "same way but wants a written reason first — it is stored with the void and shown wherever that "
      + "record turns up afterwards, so write what actually happened. Leave it empty and the popup says so on "
      + "the spot, keeping whatever you typed.",

    // Daily entry
    dailyEntryHeading: "Daily entry",
    // #646 — which flock the screen opens on.
    dailyEntryDefaultFlock:
      "The screen opens on the flock you last recorded against — Daily entry and Water share that "
      + "memory, per farm, on this device. With nothing remembered it opens on the first active flock; "
      + "a depleted one is selected by default only when the farm has no active flock — the picker still "
      + "offers them either way.",
    dailyEntryPanes:
      "Pick the flock and date at the top, then work through two panes side by side: <strong>1 Egg "
      + "counts</strong> (total, cracked, dirty, discarded, deaths) and <strong>2 Grading</strong>. The counts "
      + "produce a <strong>sellable</strong> figure, and that is the number the grades have to add up to. A "
      + "draft can leave that partly done, or not started at all — submitting needs it exact.",
    dailyEntryGradingDown:
      "Grading counts <strong>down</strong>. Beside the grades is how many sellable eggs you still have "
      + "to place. It turns green the moment the day adds up, and red if you go over. Going over blocks "
      + "saving the draft as well as Submit. Submit is blocked whenever that count is above or below zero. "
      + "A draft may be partly graded, or not graded at all.",
    dailyEntryButtons:
      "Every count has <strong>−</strong> and <strong>+</strong> buttons. Tap for one, or "
      + "<strong>hold</strong>. It speeds up as you go, so a few hundred eggs takes about a second. A "
      + "grade's <strong>+</strong> does not stop at the day's current total. Count the grades first and "
      + "the total catches up to match. It only ever raises the total, never lowers it, so trimming the "
      + "total on step 1 never pushes a grade back down. Farms that count by the tray can make each tap "
      + "count a whole pack unit instead of one egg. The farm default lives in <strong>Settings</strong>, "
      + "and each person can pick their own on their <strong>Account</strong> screen. When a pack unit is "
      + "in force the buttons say so themselves (<strong>−30 / +30</strong>), and a note above the panes "
      + "names the unit. Typing still enters exact numbers.",
    dailyEntryPutAllIn:
      "Most days end the same way — one grade takes whatever is left. <strong>Put all in…</strong> beside the "
      + "remaining count does it in one move: drag it onto a grade, or tap it and pick one.",
    dailyEntrySaveBar:
      "Both save buttons stay in a bar at the bottom of the screen as you scroll. On a phone that bar also "
      + "shows the sellable count and how many are left, so you never lose sight of whether the day adds up.",
    dailyEntrySaveSubmit:
      "<strong>Save draft</strong> keeps the day editable. <strong>Submit</strong> makes it official: it "
      + "creates the day's egg lots and records deaths in the flock's bird ledger. Workers can no longer edit "
      + "it — an admin can adjust or void it (see \"Fixing mistakes\").",
    dailyEntryLocking:
      "Submitted entries <strong>lock automatically after 7 days</strong>. Locked only means the correction "
      + "window for routine fixes has passed — admin adjust/void still works on locked entries.",
    dailyEntryToday:
      "\"Today\" means <strong>your farm's today</strong>, not the clock in some other part of the world. You "
      + "can record any day up to and including it; a day that has not happened yet on the farm is refused — "
      + "here and everywhere else you enter a date: feed and water use, feed purchases and stock corrections, "
      + "expenses, orders, payments, and a flock's placement date. The same date decides when eggs come out of a "
      + "withdrawal period, which eggs a sale can take, the day a flock is depleted or archived on, and the "
      + "range reports open on — so nothing disagrees about what day it is.",
    dailyEntryOnePerDay:
      "One entry per flock per day. Reopening a day that has a draft loads it for editing and shows an "
      + "<strong>Editing draft</strong> badge beside the title, so picking up saved work never looks like "
      + "starting fresh. If prefill fails, saving is blocked until it succeeds so an existing draft is never "
      + "silently overwritten.",
    dailyEntryDepletedBackfill:
      "Depleted flocks accept backfilled entries up to their depletion date; archived flocks accept none.",

    // Flocks & birds
    flocksHeading: "Flocks & birds",
    flocksCurrentBirds:
      "A flock's <strong>current birds</strong> = its starting count minus everything in its <strong>bird "
      + "ledger</strong>: deaths (added automatically when entries are submitted), <strong>culls</strong> "
      + "(birds deliberately removed — sold, slaughtered, given away), and manual <strong>adjustments</strong> "
      + "(count corrections, either direction).",
    flocksLifecycle:
      "Lifecycle: <strong>Active</strong> (normal) → <strong>Depleted</strong> (birds gone; history stays, "
      + "backfill allowed) → <strong>Archived</strong> (hidden from daily work). Depleting and archiving ask "
      + "for confirmation; both are reversible with <strong>Reactivate</strong>.",
    flocksEditing:
      "Editing a flock (<strong>edit</strong> on the row or in the record inspector) checks for concurrent "
      + "changes. If someone else saved first, the save is refused and the form reloads their values so you "
      + "can re-apply your changes.",
    flocksPermissions:
      "Owner and Manager create flocks. Everyone can view the flocks they're permitted to see and their bird "
      + "ledgers. Editing a flock, lifecycle changes, and recording culls/adjustments are admin-only.",

    // Egg grades
    gradesHeading: "Egg grades",
    gradesBuckets:
      "Grades are your farm's grading buckets — sizes (Large…), qualities (Cracked…), or custom. Only "
      + "<strong>saleable</strong> grades appear in entry capture and on orders; non-saleable buckets are "
      + "bookkeeping.",
    gradesDeactivating:
      "Grades are never deleted. <strong>Deactivating</strong> removes a grade from capture and order "
      + "pickers: its stock stays counted and order lines added earlier can still confirm, but it can't be "
      + "put on <em>new</em> order lines — reactivate the grade to sell remaining stock. History keeps "
      + "showing its name.",
    gradesLowStockFloor:
      "A grade can carry a <strong>Low-stock floor (eggs)</strong> — the point at which Stock and the "
      + "Dashboard start warning that the grade is running out. Leave it blank for no warning. Only an "
      + "Owner sets or clears a floor; everyone else sees it in the table and the record inspector.",
    gradesAdminOnly: "The grade catalog is configuration — managing it is admin-only.",

    // Products
    productsHeading: "Products (admin)",
    productsWhatYouSell:
      "Products are what you sell — \"Large Eggs by the dozen\", \"Mixed carton\". Each egg product points "
      + "at an egg grade (that's where its stock comes from) and carries a selling unit and an optional "
      + "default price. Only egg products exist for now.",
    productsPackedUnits:
      "<strong>Packed units</strong> set how many eggs each unit holds — your carton might be 12, 18, or 30. "
      + "Changing a unit only affects future sales; past orders keep the count they were sold with.",

    // Stock
    stockHeading: "Stock",
    stockLots:
      "Every grade expands into its <strong>lots</strong> (one per submitted day), and every lot into its "
      + "<strong>movement ledger</strong> — an explicit line for each production, sale, correction, or void. "
      + "The running sum always equals the balance shown; nothing changes stock without leaving a line. "
      + "The lot list shows the newest 50 at a time — narrow it with the <strong>From/To</strong> dates "
      + "to reach an older lot, or keep loading more.",
    stockRestricted:
      "Stock is the sum of your egg lots per grade. The <strong>restricted</strong> column is reserved for "
      + "medication withholding periods — that feature arrives with medication tracking. <strong>Nothing "
      + "marks eggs restricted yet, so the system does not enforce withdrawal times today</strong> — manage "
      + "withholding periods outside Cluckwork for now.",
    stockFifo: "Selling always takes the oldest lots first, so stock naturally rotates.",
    stockLowStockFloor:
      "A grade whose available eggs have fallen below its <strong>Low-stock floor</strong> is flagged "
      + "here and on the Dashboard: a band at the top of the board counts them, and each grade carries a "
      + "<strong>Below floor</strong> tag with how far short it is. Restricted eggs do not count towards "
      + "the floor — they cannot be sold. Floors are set per grade on Egg grades.",
    stockWriteOff:
      "Lost stock — breakage, spoilage, eggs used by the household — is recorded with <strong>write off</strong> "
      + "on the lot (Owner/Manager, reason required). It lowers the lot's available count without touching the "
      + "day's production figures; a recount can also add eggs back, up to what was previously written off. If "
      + "the recount says the day's <em>laying</em> was wrong, adjust the daily entry instead.",

    // Feed & inventory
    inventoryHeading: "Feed & inventory",
    inventoryItems:
      "<strong>Items</strong> define what you track (feed, supplements…) and the unit it's measured in. The "
      + "unit locks once stock has been received — quantities on record must keep meaning what they meant. "
      + "On a phone each item is two lines — name and on hand above, then category, cost and "
      + "<strong>Inactive</strong> — and tapping one opens its details with <strong>edit</strong>, "
      + "<strong>deactivate</strong> and <strong>open</strong>.",
    inventoryPurchaseUsage:
      "<strong>Record purchase</strong> books received stock as a dated lot with its cost. Feeding a flock "
      + "is recorded on the <strong>Feed page</strong> — a feedable item's panel links straight there with "
      + "the item preselected.",
    inventoryLedger:
      "Every change lands in the item's <strong>movement ledger</strong> — purchases, usage, corrections. "
      + "Ledger rows are never edited or deleted.",
    inventoryCorrections:
      "Typos and spoilage are fixed with <strong>corrections</strong>: an <em>Adjustment</em> (either "
      + "direction) or a <em>Discard</em> (write-off) against a specific lot, always with a reason. The "
      + "original row and the correction both stay visible.",
    inventoryPermissions:
      "Recording purchases and usage is open to everyone; the item catalog and stock corrections are "
      + "admin-only.",

    // Feed (#446 — its own page, out of the Inventory drill-down)
    feedRationPreview: "Ration check shows On hand, Issue, and After issue before you record feed. It previews the entered quantity; stock changes only after recording succeeds.",
    feedHeading: "Feed",
    feedRecording:
      "<strong>Record feed</strong> logs what a flock ate on a day: pick the flock, the item (current "
      + "stock shows right in the picker), the amount, and the date. Stock drains from the oldest "
      + "purchases first — only lots that existed on that date — and the cost estimate comes from the "
      + "actual lots consumed. The page's history lists every feeding with its estimated cost. "
      + "On a phone, tap Log feed to open the form and tap a row for its item, cost, and note.",
    feedCorrecting:
      "Feed records are <strong>never edited</strong>: the stock they drew is already in the ledger, so a "
      + "mis-entry is fixed with an Inventory <strong>adjustment</strong> on the affected lot (reason "
      + "required), which stays visible beside the original.",
    feedDailyEntry:
      "The <strong>Daily Entry</strong> page shows the selected flock and day's feed and water at a "
      + "glance, linking here. A feed or water record made while that day's entry already exists also "
      + "remembers that entry — records made before it stay unlinked on purpose; the day itself is what "
      + "ties them together.",

    // Water
    waterModes: "Choose Direct amount to enter a quantity, or Meter readings to enter Meter start and Meter end. Reading check previews the Result before you record.",
    waterHeading: "Water",
    waterRecording:
      "Record what each flock drank per day: either a direct amount (liters or gallons) or <strong>meter "
      + "readings</strong> — the amount is then the meter delta (end − start). On a phone, tap Log water "
      + "to open the form, then tap a row for its source, meter readings, note, and correction action.",
    waterCorrecting:
      "Water records have no stock behind them, so mistakes are fixed by <strong>correcting the record "
      + "directly</strong> (the \"correct\" button, admin-only) — no compensating entries. The flock and date "
      + "are fixed: picked wrong, record it again under the right one.",
    waterLifecycle:
      "Same lifecycle rule as everywhere: depleted flocks accept backfill up to their depletion date, "
      + "archived flocks accept nothing.",

    // Customers & sales
    salesHeading: "Customers & sales",
    salesCustomerEdit:
      "A customer's details (name, phone, email, address, note) can be edited at any time from the "
      + "Customers page.",
    // #512 US5 — the Customers page and dashboard customer-name links.
    salesCustomerLink:
      "A customer's name on the Customers page and on the dashboard is a link into Sales, filtered to "
      + "that customer's orders.",
    salesDrafts:
      "Orders start as <strong>drafts</strong>. Add lines by picking a <strong>product</strong>, a packed "
      + "unit (dozen, carton, …), a whole-number quantity, and a price per unit, prefilled from the "
      + "product's default converted to the unit in <strong>Per</strong> (an egg at $0.45 is $13.50 a "
      + "tray) and allowing decimals. Edit freely, or <strong>cancel</strong>, which keeps the "
      + "draft read-only. The quantity counts <strong>units, not eggs</strong>. The field is labeled with "
      + "the unit and shows the resulting egg count while you type, so 2 trays reads as 60 eggs, not 60 "
      + "trays. Each line remembers how many eggs its unit held when it was added, so redefining a carton "
      + "later never changes old orders. Choose <strong>close</strong> while an order loads to keep the "
      + "panel closed, and <strong>open</strong> again to view it. When an order refreshes, editing ends if "
      + "the order is no longer a draft or the line is gone. Unedited inputs follow the refreshed line. "
      + "Unsaved ones stay visible and block save if the fetched quantity or price changed. Choose "
      + "<strong>reload line</strong> to replace both inputs with the latest fetched values. Changes made "
      + "after the last fetch are not detected here. "
      + "On a phone the Orders list is two lines per order — date, customer and total above, then status, "
      + "outstanding, discount and reference — and tapping one opens its details with <strong>Audit "
      + "history</strong> and <strong>open</strong>. The Status, Customer and <strong>Unpaid "
      + "only</strong> filters share one <strong>Filters</strong> dialog, reached from the chips above "
      + "the list.",
    salesListPrice:
      "Each line also shows its <strong>List price</strong>, the product's price when the line was added, "
      + "next to a <strong>Discount</strong> worked out from it. That Discount is an amount and a percent "
      + "when the line sold under list, <strong>Above list</strong> when it sold over, and \"No list "
      + "price\" when there is nothing comparable to measure against. A line taken before the farm started "
      + "keeping list prices says \"List price not recorded\" instead, which means nobody can tell whether "
      + "it was discounted. A line sold under list is marked three ways, so it survives a greyscale print. "
      + "It carries a <strong>Below list</strong> tag beside the product, its List price struck through, "
      + "and a tinted row. The order's <strong>Discount</strong> is totalled directly above the order "
      + "total, as an amount and a percent of list. Where part of the order has no list price, the total "
      + "says so rather than pretending to cover it. The Orders list carries the same figure in its own "
      + "<strong>Discount</strong> column, so a discounted order is visible without opening it, and an "
      + "order whose every line predates list prices reads \"List price not recorded\" there, never zero.",
    salesCommitment: "Stock commitment previews the eggs in the order, including an unsaved quantity edit. Stock is allocated only when Confirm order succeeds.",
    salesConfirming:
      "<strong>Confirming</strong> an order allocates real stock — oldest lots first — and is the point "
      + "where inventory changes hands.",
    salesDiscountCeiling:
      "Your farm can cap how much of a discount you may give. When it does, the Sales screen says so "
      + "and a line over the cap carries an <strong>Over maximum</strong> tag, with <strong>Confirm "
      + "order</strong> disabled until the line is repriced. The order stays a draft — nothing is "
      + "queued and nobody is notified, so ask an owner or manager, who can confirm it untouched. "
      + "Owners and managers are never capped. Only an owner sets the cap in Farm settings as "
      + "<strong>Maximum discount</strong>.",
    salesVoiding:
      "A mistaken confirm is undone with <strong>Void</strong> (admin-only, reason required): the eggs go "
      + "back to the exact lots they came from, and the order stays listed as Voided. Voiding is for "
      + "mistakes, not for returns of delivered goods. (Orders confirmed before lot-level allocation tracking "
      + "existed can't self-serve void — ask your administrator.)",
    salesPayments:
      "<strong>Payments</strong> are open to Sales, Manager and admin, and only an admin or manager can "
      + "void one. A confirmed order's panel shows its settlement history. Record partial payments there, "
      + "each with a date, an amount, a method and an optional reference, until the outstanding amount "
      + "reaches zero. Overpaying is refused. A wrong payment is <strong>voided</strong>, with a reason "
      + "required, and the outstanding grows back. An order with payments can't be voided until its "
      + "payments are voided. The Customers page shows each customer's outstanding balance. The Orders list "
      + "carries an <strong>Outstanding</strong> column per order, with an <strong>Unpaid only</strong> "
      + "tick box that narrows the whole list, not just the rows on screen, to the orders still owing "
      + "something. "
      + "On a phone the settlement history is two lines per payment, and tapping one opens its details, "
      + "where an admin finds <strong>void</strong>.",

    // Reports
    reportsHeading: "Reports",
    reportsProduction:
      "The <strong>Production</strong> tab is open to everyone. Pick a date range to see per-day eggs, losses, "
      + "sellable, condition, deaths, and <strong>hen-day %</strong>, with period totals and a by-grade "
      + "breakdown. Draft and voided entries don't count. Hen-day % is eggs collected ÷ hen-days × 100, and "
      + "it divides by the hen-days of the <strong>flocks that recorded that day</strong>. A flock that "
      + "filed nothing produced no eggs this report can see, so counting its birds would report a lay rate "
      + "nothing supports. The <strong>Hen-days</strong> column is every bird alive, recorded or not, so "
      + "the gap between the two is what is missing. A day nobody recorded shows a dash rather than 0%. "
      + "A figure above 100% is flagged: a hen lays at most one egg a day, so more eggs than recorded "
      + "hen-days means a filing and the bird ledger disagree, and that flock's bird count needs checking. "
      + "The <strong>Sellable %</strong> and <strong>Loss %</strong> tiles split the period's eggs into "
      + "stock and losses, following the Cracked and Dirty grades' saleable setting, and together they "
      + "add up to 100. The <strong>By flock</strong> table gives the same period per flock: one row for "
      + "every flock that filed in the range, with eggs, <strong>Losses</strong>, <strong>Sellable</strong>, "
      + "deaths, <strong>Recorded</strong>, <strong>Rated eggs</strong> and <strong>Hen-day %</strong> — and the rows "
      + "add up to the period totals. Each flock's rate follows the same rules: recorded hen-days only, "
      + "its own eggs as the numerator. A flock with no recorded exposure shows a dash, never 0. With "
      + "more than ten flocks the table starts with the ten highest-egg flocks, and a "
      + "<strong>Show all (N)</strong> button reveals the rest.",
    // #396 — the new column needs explaining because two of its neighbours look
    // like they should already cover it: Losses shows the same cracked/dirty
    // numbers (as counts, whether sold or not), and Sellable is the graded
    // figure that deliberately excludes them.
    reportsCondition:
      "<strong>Condition</strong>: cracked and dirty eggs that became stock instead of being written off. "
      + "They are counted in <strong>Egg counts</strong>, never graded by hand, so they are not part of "
      + "<strong>Sellable</strong> — add the two together for everything the day produced that you can "
      + "sell. A day shows 0 here if you have those grades switched off in Settings, and days recorded "
      + "before you switched them on keep showing 0 — turning a grade on never rewrites a past day.",
    reportsMoney:
      "The <strong>Money</strong> tab (admin): sales summary for the range's orders (revenue / paid / outstanding), "
      + "<strong>Eggs sold</strong> — individual eggs on confirmed egg lines, with the by-grade split — "
      + "expenses by category, <strong>Feed cost per dozen</strong> — feed cost in the range divided by "
      + "dozens collected (official eggs ÷ 12; a range with no eggs shows a dash). Feed taken from a lot "
      + "with no unit cost adds zero, so the figure can read low — and <strong>basic profit</strong> — "
      + "confirmed revenue minus recorded expenses, no cost-of-goods.",
    reportsComparison: "Headline figures compare with the immediately preceding period of the same length. Rates use percentage points (pp); counts and money use percent change. A zero or missing previous value, or a failed comparison read, shows no change.",
    glossaryPreviousPeriodTerm: "Previous period",
    glossaryPreviousPeriodDef: "The same number of days immediately before the selected report range. Rates compare in percentage points; counts and money compare as (current minus previous) divided by the absolute previous value, then multiplied by 100. A zero or missing previous value shows no change.",
    reportsThrottle:
      "<strong>If a report is refused</strong>: the farm runs only a few reports at a time, so one "
      + "busy screen cannot slow the app for everyone else. Asking for several at once — a few people "
      + "opening Reports together, or repeated retries — can come back as <strong>try again shortly</strong> "
      + "instead of a table. Nothing was recorded and nothing was lost: press <strong>retry</strong> "
      + "on the Reports screen a moment later and it re-runs with the same dates you picked.",

    // Expenses
    expensesHeading: "Expenses (admin)",
    expensesRecording:
      "Record money going out: date, category, description, and amount in the farm's currency, optionally "
      + "tied to a flock. The date range uses the farm's own dates, not a browser clock elsewhere, and "
      + "shows a running total for the period you pick. Categories are managed on the same screen. "
      + "Deactivating one hides it from new expenses, and recorded ones keep it. On a phone, tap Add expense "
      + "for the form and Manage categories, use the filter chips for the period and category, and tap a row "
      + "for its details and actions.",
    // #679 — the two filter-row controls, named exactly as they are labelled.
    expensesClearingFilters:
      "The range opens on the current farm month. <strong>Clear filters</strong> beside the controls puts it "
      + "back there — it is there while rows are still listed, not only when a filter has hidden everything — "
      + "and when the month itself is empty, <strong>Show all time</strong> widens the view to every period.",
    expensesCorrections:
      "Corrections edit the expense in place (<strong>correct</strong> on the row or in its phone details). If someone else "
      + "corrected it first, the form reloads their values and asks you to re-apply. The currency an expense "
      + "was recorded in never changes.",
    expensesAdminOnly:
      "Expenses are money data, so the whole screen — viewing included — is admin-only, unlike the "
      + "production screens where workers record.",

    // History
    historyReconciliation: "The Reconciliation line compares collected eggs minus losses with sellable and graded eggs. The ≠ sign means the counts still differ. Mortality remains separate.",
    historyHeading: "History",
    historyBrowse:
      "Browse recorded daily entries newest-first, filtered by flock and date range. The status column shows "
      + "the entry's life: Draft, Submitted, Locked (7+ days old), Adjusted (hover for the reason), or "
      + "Voided.",
    historyAdminActions:
      "Admins correct from here: <strong>adjust</strong> reopens the entry in the same two-step form as "
      + "Daily entry — same sellable count, same grading chip, same <strong>put all in…</strong> shortcut "
      + "— with a reason required; <strong>void</strong> undoes the whole entry. Stock and the bird ledger "
      + "follow automatically.",
    historyDraftEdit:
      "Draft rows have an <strong>edit</strong> link (everyone, not just admins) that jumps back to the "
      + "Daily entry screen with that flock and day loaded — drafts are edited there, not adjusted.",

    // Audit log
    auditHeading: "Audit log (admin)",
    auditLog:
      "Every corrective, destructive, or configuration change lands in the audit log automatically: who did "
      + "it, when (UTC), what it touched, and the reason where one was given. Written together with the "
      + "change itself — a failed action leaves no trace, a successful one always does — and never editable, "
      + "by anyone.",
    auditRecordTypeFilter:
      "The Audit log's \"Record type\" filter shows only events for the chosen type. It also narrows the "
      + "\"Action\" choices to actions for that type. From and To limit the results to the selected UTC days.",
    // #679 — the control, and the one thing it deliberately does NOT clear.
    auditClearingFilters:
      "<strong>Clear filters</strong> beside those controls resets all of them at once. It leaves the record "
      + "you arrived on: opening the log from a row's Audit history link scopes it to that record, and that "
      + "scope is not one of the filters.",
    // #800 — control names match the audit catalog's labels (#688).
    auditConnectedApps:
      "When someone works through a <strong>connected app</strong>, such as an AI assistant they approved, "
      + "the event still names that person, and the line under it adds \"via\" and the app's name. The app "
      + "chose its own name, so read it as a description, not proof of who made the app. <strong>Only actions "
      + "through connected apps</strong> hides what people did directly. Open an event and press "
      + "<strong>Show only</strong> followed by the app's name to see just that app's actions.",
    auditRecordHistory:
      "Flocks, Egg grades, Daily entry history, Sales and Expenses each carry a History column showing who "
      + "created the record and when, plus who last changed it if anyone has. It is read from the same audit "
      + "log, so it needs no extra permission: if you can see the record, you can see its history.",
    auditRecordHistoryLink:
      "That column is a summary, not the whole story. Flocks, Egg grades, Daily entry history, Sales orders, "
      + "and Expenses each carry an \"Audit history\" link on their own screen that opens the full trail for "
      + "that one record — every corrective or configuration change, not just the creation and the most "
      + "recent one — without hunting through the global Audit log above and filtering it yourself. Egg lots "
      + "carry a similar \"Adjustment history\" link instead — narrower on purpose: only manual write-offs "
      + "and recounts are recorded against a lot itself, so this shows those, not the lot's full story.",
    auditRecordHistorySubmit:
      "Saving a daily entry and submitting it is one act, not a change. Do both yourself and the History "
      + "column names you as the creator, with no change against you. If somebody else submits your draft, "
      + "their submit shows as the last change, so you can always see who made a day's numbers official. "
      + "Either way the column tells you WHEN it was submitted, since that is when the eggs entered stock. "
      + "Confirming a sales order works the same way, and shows when stock was allocated. Correcting an "
      + "entry after it is locked always shows, even if you created it, and so does cancelling your own "
      + "draft order. Editing your own draft before submitting it stays hidden, because that is just "
      + "writing it. If somebody else edits your draft, their change is shown, so the person whose numbers "
      + "went into stock is never invisible. Once they have, your own later edits are shown too. Put the "
      + "numbers back the way you wanted them and the column names you and the time you did it, not the "
      + "edit you overwrote.",
    // #500 — these system-actor labels appear on a REAL farm's audit log, not
    // just in demo data: offline commands run with no signed-in person.
    auditSystemActors:
      "A few entries are made by the system rather than by a person, and show a name in brackets instead of "
      + "an email. \"(bootstrap-admin)\" is the command that created your very first owner account, before "
      + "anyone existed to do it. \"(provision-account)\" creates a new farm and its first Owner before "
      + "anyone on that farm can sign in. \"(break-glass)\" is the emergency command that resets a password "
      + "when everyone is locked out. \"(suspend-account)\" and \"(reactivate-account)\" take the whole farm "
      + "offline and bring it back. \"(rename-account)\" changes your farm's code, and records the old and "
      + "new codes. Those last four also record the machine they were run from and the reason given, so an "
      + "emergency reset or an operator change is never anonymous. \"(clear-passkeys)\" removes passkeys "
      + "before passkeys are turned off or the site moves to a new address, and records the reason given. "
      + "Everything else names the person who did it.",
    auditRecordHistoryOlder:
      "Records created before this was added show no \"created by\" line. There is no creation entry in "
      + "the log for them, and none is invented after the fact. If such a record has been changed since, "
      + "that change still shows. The History column is empty only when there is nothing at all.",

    // Export & backup
    exportHeading: "Export & backup (admin)",
    exportCsv:
      "The Export screen downloads your data as CSV files you can open in any spreadsheet — one dataset at a "
      + "time, or everything at once as a zip (the <strong>full backup</strong>, with a manifest of row "
      + "counts). Keep a copy somewhere safe on your own schedule; automatic scheduled backups come in a "
      + "later phase.",
    exportFormats:
      "Money columns hold minor units (cents) plus the currency — exact values, not display formatting. "
      + "Dates are ISO (YYYY-MM-DD), and timestamps are UTC.",

    // Farm settings
    farmSettingsHeading: "Farm settings (owner only)",
    farmSettingsIntro:
      "Only an owner can open or change <strong>Setup → Farm settings</strong>. It holds the farm's name "
      + "and the four things that decide how "
      + "everything reads: <strong>timezone</strong>, <strong>locale</strong>, <strong>currency</strong> and "
      + "<strong>unit system</strong>. First day of week and the date and time formats are optional — leave "
      + "them blank and the locale decides. The timezone takes effect everywhere the moment it is saved; the "
      + "rest are recorded against the farm and will drive how amounts, dates and measurements are displayed "
      + "once that formatting lands.",
    farmSettingsTimezone:
      "The <strong>timezone</strong> is the farm's day. Every field that records <em>when something "
      + "happened</em> opens on it and refuses to go past it for what you record, whatever day the phone or "
      + "laptop in your hand is on. Those fields are daily entry, flocks, water, feed usage, stock "
      + "purchases, expenses, orders and payments. So a device travelling ahead of the farm cannot offer a "
      + "date the save then refuses. Dates meant to fall in the future are not capped, such as a "
      + "<strong>stock item's expiry date</strong>.",
    farmSettingsCurrency:
      "The <strong>currency</strong> locks the moment the farm records its first amount — a sale, a payment, "
      + "an expense, a priced product, or money spent on feed. The field shows as locked with the reason "
      + "rather than letting you type a code that would be refused. Nothing already recorded is ever "
      + "re-priced, which is exactly why it locks.",
    farmSettingsLogo:
      "The <strong>logo</strong> replaces the Cluckwork mark in the sidebar for everyone at the farm. PNG, "
      + "JPEG or WebP, up to the size limit shown on the screen (2 MB by default) and 4096 pixels a side. "
      + "Animated images are refused rather than flattened. What gets stored is a rebuilt copy: camera and "
      + "location details are stripped out on the way in — a photo taken on a phone carries where it was "
      + "taken, and for a farm that is its address. Remove it and the sidebar goes back to the Cluckwork mark.",
    // #452 — the preset dropdown + Custom escape hatch for date/time format
    // overrides, replacing what used to be a bare free-text field.
    farmSettingsDateTimeFormat:
      "<strong>Date format</strong> and <strong>time format</strong> offer a few common choices in a "
      + "dropdown. For anything not listed, choose <strong>Custom…</strong> and type your own. Every date "
      + "in a list is shown through the date format, and with none set, through the farm locale's own short "
      + "form. Those lists are daily entries, egg lots, orders, payments, expenses, feed and water records, "
      + "and reports, so open any of them to see a custom value rendered. The presets are all safe choices. "
      + "Nothing displays a time through the time format yet, so a broken custom time value would not be "
      + "visible today.",
    farmSettingsSquareLogo:
      "The logo shows in the sidebar at about the height of a line of text. A simple, tightly-cropped mark "
      + "and a <strong>wide wordmark</strong> both read fine there — a wordmark keeps its own shape and uses "
      + "the horizontal space rather than being squashed into a square. What does not work at that size is a "
      + "detailed picture or a busy scene: it shrinks to something unreadable. Give a detailed image to the "
      + "farm banner instead, where it is shown full-size.",
    farmSettingsBanner:
      "The <strong>banner</strong> is a second, independent image shown full-size on a splash screen right "
      + "after signing in, once per sign-in — a wide or detailed picture works well here, unlike the small "
      + "sidebar logo above. It has its own size limit (5 MB by default) and its own presence: a farm can "
      + "have a logo, a banner, both, or neither. If none is set, the splash is skipped entirely.",
    farmSettingsCountingUnit:
      "<strong>Daily Entry counting unit</strong> sets how much the entry screen's +/− buttons count by for "
      + "everyone on the farm — one egg, or a pack unit like Tray (30 per tap). Only units with an active "
      + "eggs-per-unit definition on the Products screen can be picked, and each person can override it for "
      + "themselves on their Account screen.",
    farmSettingsWorkerSaleAllocation:
      "<strong>Worker sale allocation</strong> controls which egg lots a restricted plain Worker's sale can "
      + "draw from when confirming an order: assigned flocks only (the default) or all farm flocks. Owner, "
      + "Manager, and Sales confirmations are always farm-wide, whatever this is set to (Read-only cannot "
      + "confirm a sale at all).",
    farmSettingsMaxDiscount:
      "<strong>Maximum discount</strong> is the largest discount a Sales or Worker user may put on one "
      + "sale line, as a whole percent of that line's list price. Leave it blank for no limit. "
      + "<strong>0 is not the same as blank</strong>: it means sales staff may give nothing away at all. "
      + "Owners and managers are not capped by it and can confirm an order that goes over it.",

    // Farm palette
    farmPaletteHeading: "Farm palette",
    farmPaletteIntro:
      "Farm settings lets an owner pick the accent colour used across the app for everyone on the farm: "
      + "Aubergine, Forest, Slate or Terracotta. Selecting a palette previews it across your app without saving it. "
      + "Select Save settings to keep it for everyone; leaving or a failed save restores the saved palette."
      + " Each device also remembers the palette for each farm, so a farm's own colour can appear on the "
      + "sign-in screen before anyone signs in: when you open that farm's link, or when the device "
      + "remembers exactly one farm. A device that remembers several farms shows the default colour until "
      + "you sign in, and Forget this farm removes that farm's remembered colour along with its code.",
    farmPaletteLightNight:
      "Light and night mode are separate and personal. Each person picks their own with the toggle in the "
      + "sidebar, on each device, and the farm palette never overrides it — every palette is designed to work "
      + "in both.",

    // Account (#444) — the personal counterpart to Farm settings.
    accountHeading: "Your account",
    accountPassword:
      "<strong>Change password</strong> needs your current password and signs your other devices out — every "
      + "role can do this for themselves. If you have a passkey and passkeys can be used at this web address, "
      + "<strong>Change password</strong> confirms with your passkey on submit (or use <strong>Use an "
      + "authenticator code</strong> if you also have an authenticator app); with only an authenticator app, "
      + "it asks for a code.",
    accountLanguage:
      "<strong>Language</strong> switches the interface just for you, immediately, on every device you "
      + "sign into. The first time you switch to a language on a device, you need an internet connection. "
      + "After that, it works offline too.",
    accountCountingUnit:
      "<strong>Daily Entry counting unit</strong> — how much YOUR +/− taps count by, overriding the farm "
      + "default from Settings. Pick a pack unit like Tray to count by the tray, or follow the farm "
      + "default so a later farm-wide change follows you automatically.",
    accountSecurity:
      "<strong>Security</strong> turns on two-factor authentication with <strong>Set up</strong>: scan the QR "
      + "code with your authenticator app, enter its code, then save the ten recovery codes it shows once. "
      + "They stay on screen, even if you go to another page, until you tick that you saved them. "
      + "A sign-in or sign-out in another tab, or the end of your session, also removes them, and "
      + "<strong>Regenerate</strong> then gives you a new set. "
      + "Once it's on, <strong>Regenerate</strong> replaces your recovery codes, <strong>Replace authenticator "
      + "app</strong> moves Cluckwork to a new phone, and <strong>Turn off</strong> removes it. Each action "
      + "confirms it's you first: with your passkey when you have one and passkeys can be used at this web "
      + "address (showing \"Use your passkey to confirm this action.\" above the action's button, with "
      + "<strong>Use password and authenticator code</strong> when you also have the app), your password and a "
      + "code when two-factor authentication is on without a passkey, or your password alone when you have "
      + "neither. Turning it on, replacing the app and turning it off sign out your "
      + "other devices and connected apps. If you have a passkey, <strong>Turn off</strong> is hidden where "
      + "passkeys cannot be used at this web address, because your authenticator app is the only second factor "
      + "that works here.",
    accountPasskeys:
      "<strong>Passkeys</strong>, in the same section, let you sign in with your fingerprint, face or device PIN "
      + "when passkeys are on at this web address. "
      + "<strong>Add passkey</strong> confirms it's you first — with an existing passkey if you have one, your "
      + "password and a code when two-factor authentication is on, or your password alone — then you name the "
      + "passkey and your browser creates it. You can have up to five. "
      + "<strong>Rename</strong> changes a name, and <strong>Remove</strong> confirms it's you the same way. "
      + "Adding your first passkey while two-factor authentication is off, and removing a passkey, sign out your "
      + "other devices and connected apps; this device stays signed in. A passkey works only at the web address "
      + "where it was made, so where the farm uses more than one address each passkey shows its own. While "
      + "passkeys are off at this address, the list keeps only <strong>Remove</strong>, and a user who has only "
      + "passkeys sees a warning with the confirmation button disabled where a passkey cannot be used. Where "
      + "passkeys are on, an Owner with one passkey and no authenticator app sees a suggestion to add a backup. "
      + "Anyone who skips the one-time sign-in suggestion with <strong>Not now</strong> can still add a passkey here "
      + "anytime.",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication.
    accountOwnerTwoFactor:
      "<strong>Owners</strong> must set up a passkey or two-factor authentication. Until your deadline, the "
      + "<strong>Dashboard</strong> and the <strong>Account</strong> screen show the date and time to set it up "
      + "by, with <strong>Set up</strong>. When passkeys are on at this web address, <strong>Set up</strong> "
      + "opens <strong>Account</strong> › <strong>Security</strong> so you can pick <strong>Add passkey</strong> "
      + "or <strong>Set up</strong>; while passkeys are off, it opens the authenticator-app set-up directly. "
      + "After the deadline, Cluckwork shows only the <strong>Protect your account</strong> set-up screen — "
      + "offering <strong>Set up a passkey</strong> (when passkeys are on and supported here) and <strong>Set up "
      + "two-factor authentication</strong> — until either is set up, then opens the page you asked for. Set it "
      + "up before the deadline: when the set-up screen opens, changes not yet saved on the screen you were on "
      + "are lost, and you enter them again after set-up. While the requirement is on, an Owner must keep at "
      + "least one factor: <strong>Turn off</strong> is hidden when you have no passkey (and for anyone with "
      + "a passkey, <strong>Turn off</strong> is also hidden where passkeys cannot be used at this web address), and "
      + "<strong>Remove</strong> is hidden on your last passkey if you have no "
      + "authenticator app. Another Owner can still remove an Owner's passkeys on the <strong>Users</strong> screen.",

    // Install on a phone
    installHeading: "Install on a phone",
    installIntro:
      "Cluckwork can be added to a phone or tablet's home screen, where it gets its own icon and opens in "
      + "its own window without the browser bars — more room for the entry screens and quicker to reach in "
      + "the shed. It's the same app, not a separate download, so there is nothing to update from an app "
      + "store.",
    installSteps:
      "<strong>Android (Chrome):</strong> open the menu and choose <strong>Install app</strong> or "
      + "<strong>Add to Home screen</strong>. <strong>iPhone/iPad (Safari):</strong> tap <strong>Share</strong>, "
      + "then <strong>Add to Home Screen</strong>.",
    installHttps:
      "Installing is only offered over a secure (<strong>https</strong>) address. If your farm reaches "
      + "Cluckwork on a plain <strong>http</strong> one, the option does not appear. Nothing is broken, and "
      + "the app works exactly as it does in the browser.",
    installOffline:
      "Installing does <strong>not</strong> make the app work offline. It still needs a connection to load "
      + "and save; only the app's own screens are kept on the device so it starts quickly. Recording while "
      + "offline is planned work, not something installing turns on.",
    installNewVersion:
      "When a new version is released you'll see <strong>\"A new version of Cluckwork is ready\"</strong>. "
      + "It waits for you rather than reloading while you're typing — press <strong>Reload</strong> when "
      + "you're at a good moment, or <strong>Later</strong> and it will ask again next time. Nothing is lost "
      + "by leaving it.",

    // Fixing mistakes (table cells are prose, part of 6a)
    mistakesHeading: "Fixing mistakes",
    mistakesIntro:
      "Every fix in this table needs an admin sign-in (see \"Who can do what\") — workers record, admins "
      + "correct. The one exception: a <em>draft</em> is still recording, not correcting, so workers edit "
      + "their own drafts.",
    mistakesTableMistakeHeader: "Mistake",
    mistakesTableFixHeader: "Fix",

    mistakesRow1Mistake: "Depleted or archived the wrong flock",
    mistakesRow1Fix: "Flocks → <strong>Reactivate</strong> (fully reversible)",

    mistakesRow2Mistake: "Wrong bird count",
    mistakesRow2Fix: "Flocks → bird ledger → <strong>Adjustment</strong> (either direction)",

    mistakesRow3Mistake: "Confirmed the wrong sales order",
    mistakesRow3Fix:
      "Sales → open the order → <strong>Void order</strong> (stock returns to its lots; reason required). "
      + "If payments were recorded on it, void those first.",

    mistakesRow4Mistake: "Recorded a wrong payment",
    mistakesRow4Fix:
      "Sales → open the order → payments → <strong>void</strong> (reason required): the row is kept and the "
      + "outstanding amount grows back.",

    mistakesRow5Mistake: "Wrong <em>quantity</em> in a feed purchase / spoiled feed",
    mistakesRow5Fix:
      "Inventory → open the item → <strong>Correct stock</strong> (Adjustment or Discard against the lot; "
      + "reason required). Only quantities are correctable — a wrong cost, date, or lot number can't be "
      + "fixed yet, so double-check those before saving.",

    mistakesRow6Mistake: "Over- or under-recorded feed usage",
    mistakesRow6Fix:
      "Same correction form: a positive Adjustment returns over-used stock to the lot (up to what it "
      + "received); a negative one removes under-recorded stock. The usage record itself and its cost "
      + "estimate stay as recorded — corrections fix the stock, not the history.",

    mistakesRow7Mistake: "Wrong water record",
    mistakesRow7Fix:
      "Water → <strong>correct</strong> on the record — amounts, source, meters, and note edit in place (no "
      + "stock behind water). Flock and date are fixed: picked wrong, record it again under the right one.",

    mistakesRow8Mistake: "Wrong numbers in a <em>submitted</em> daily entry",
    mistakesRow8Fix:
      "History → <strong>adjust</strong> (admin) — totals, losses, mortality, and grade split, with a "
      + "required reason. The corrected grades must add up to the corrected sellable count exactly, the same "
      + "rule Submit uses, and <strong>Save adjustment</strong> is blocked until they do. Stock and the bird "
      + "ledger update to match automatically, but eggs already sold can never be un-counted: shrinking a "
      + "grade below what was sold is refused. The previous values stay visible on the entry.",

    mistakesRow9Mistake: "Entire <em>submitted</em> entry is wrong (wrong flock or day)",
    mistakesRow9Fix:
      "History → <strong>void</strong> (admin, reason required): its egg lots empty, its deaths are "
      + "reversed in the bird ledger, and the entry is kept as Voided. Refused if any of its eggs were "
      + "already sold — void the sale first. Voiding frees the day: the correct entry can then be recorded "
      + "for the same flock and date.",

    mistakesRow10Mistake: "Mistake in a <em>draft</em> entry or order",
    mistakesRow10Fix:
      "Edit it — draft numbers, grade lines, and order lines are all editable (draft entries: History → "
      + "<strong>edit</strong> jumps to the Daily entry screen with the day loaded). The flock/date of an "
      + "entry and the customer/date of an order are fixed, though: picked wrong, just record it again under "
      + "the right one (and cancel the wrong draft order).",

    // The in-app glossary: one term/definition pair per ./helpGlossary.ts
    // entry, plus the closing repo note. It is a curated subset of
    // specs/product/GLOSSARY.md, which stays the canonical termbase.
    // glossaryRepoNote's "specs/product/GLOSSARY.md" path is literal. The
    // note's <Trans> renders it through the components map, not a string.
    glossaryHeading: "Glossary",

    glossaryNavigationTerm: "Navigation",
    glossaryNavigationDef:
      "Screens live in the left sidebar on a computer. On a phone, Dashboard is the first of four bottom tabs. "
      + "Screens outside those tabs are under More.",

    glossaryPageLoadingTerm: "Page loading",
    glossaryPageLoadingDef:
      "The brief message shown while Cluckwork opens a screen that has not loaded yet. Navigation remains available, and the message disappears when the screen is ready.",

    glossarySelectedRecordInspectorTerm: "Selected-record inspector",
    glossarySelectedRecordInspectorDef:
      "On the Customers, Products, Grades, Flocks and Users screens, clicking or activating a row shows its "
      + "full details in a panel docked to the bottom of the list, instead of a popup. The table above it keeps "
      + "scrolling on its own, and the selected row stays visibly marked. "
      + "Close inspector or Escape clears the selection and returns focus to its row. "
      + "On a phone, row actions are in the inspector; wider screens also show them in the row. "
      + "On Users, select another user's row for password, change email, "
      + "flocks, reset two-factor, and disable or enable in this panel.",

    // #512 — quotes the picker's own catalog vocabulary (namedEntityPicker),
    // not a paraphrase, for the same reason as gettingAroundSearchablePicker.
    glossarySearchablePickerTerm: "Searchable picker",
    glossarySearchablePickerDef:
      "The type-to-search control used for flock and customer name fields. Typing explores results without "
      + "changing your current choice; press <strong>Enter</strong> or click a result to pick it, or "
      + "<strong>Escape</strong> to cancel and keep the previous choice. <strong>Load more</strong> fetches "
      + "further results, and <strong>Retry</strong> repeats a failed search or Load more. A remembered or "
      + "linked name that can no longer be found shows as <strong>Unavailable</strong>.",

    glossaryOperationalDayTerm: "Operational day",
    glossaryOperationalDayDef:
      "Dates mean your farm's calendar day, worked out from the farm's own timezone rather than a clock "
      + "somewhere else. It is the same \"today\" everywhere: what counts as a future date when you record "
      + "work, when eggs leave a withdrawal period, which eggs a sale can take, the day a flock is depleted "
      + "or archived on, and the range reports open on. Every field that records WHEN SOMETHING HAPPENED "
      + "opens on it and will not go past it, whatever day the device in your hand is on. Dates meant to "
      + "fall in the future are not capped — a stock item's expiry date.",

    glossaryInstallToHomeScreenTerm: "Install to home screen",
    glossaryInstallToHomeScreenDef:
      "Adding Cluckwork to a phone or tablet's home screen from the browser, so it gets its own icon and "
      + "opens in its own window without the browser bars. It is the same app, not a separate download — "
      + "nothing to update from an app store. Only offered over a secure (https) address, and it does "
      + "<strong>not</strong> make the app work offline: it still needs a connection to load and save.",

    glossaryNewVersionReadyTerm: "A new version is ready",
    glossaryNewVersionReadyDef:
      "After a release, an installed app notices the new version in the background and asks before "
      + "switching, rather than reloading while you are typing. Press Reload when convenient, or Later and "
      + "it asks again next time. Nothing is lost by leaving it — the running app keeps working until you "
      + "accept.",

    // #532 — the login screen asks for it before the email, because one
    // email can belong to several farms.
    glossaryFarmCodeTerm: "Farm code",
    glossaryFarmCodeDef:
      "The short code that names your farm on the sign-in screen. You type it before your email, because "
      + "the same email address can exist in several farms and only the code says which one you mean. It is "
      + "lowercase. It rarely changes, but an operator can change it on request, and after that you sign in "
      + "with the new code. The sign-in screen remembers the last 10 farms you have signed in with on this "
      + "device, most recent first, and offers them in a picker even when there is only one, so you usually "
      + "do not have to retype the code. Each remembered farm can be forgotten individually with its Forget "
      + "control, after a confirmation. That removes only that farm from this device, and clears nothing "
      + "else, not your language, your theme, or any other preference. A link such as /login?farm=<code> "
      + "fills the code in for you and skips the list. Signing in with a passkey, where passkeys are on at this "
      + "web address, needs no farm code because the passkey names its farm. If you do not know your farm's "
      + "code, ask your administrator, who can look it up.",

    glossaryLoginEmailTerm: "Login email",
    glossaryLoginEmailDef:
      "The address used with a farm code to sign in. An Owner can replace it immediately on the Users "
      + "screen; the old address stops working, open sessions end, and no confirmation email is sent.",

    glossaryFarmProvisioningTerm: "Farm provisioning",
    glossaryFarmProvisioningDef:
      "The operator-only command that creates a new farm, its default egg grades and packed-unit "
      + "conversions, and its first Owner in one transaction. The farm starts in UTC; after the Owner "
      + "replaces the one-time password at first sign-in, they select its IANA timezone in Settings. "
      + "It runs outside the app; farm users do not invoke it.",

    glossaryTooManySignInAttemptsTerm: "Too many sign-in attempts",
    glossaryTooManySignInAttemptsDef:
      "Sign-in is rate limited to slow password guessing: too many attempts from one place in a few "
      + "minutes are refused with this message until a short cool-off passes. It never affects an already "
      + "signed-in session.",

    // #532 — the per-farm browser-session contract in glossary form.
    glossaryForcedReauthTerm: "Several farms in one browser",
    glossaryForcedReauthDef:
      "Each farm has a separate secure session cookie, so one farm cannot overwrite or clear another farm's "
      + "session. A tab remembers its chosen farm across reloads. When a tab with no remembered farm finds "
      + "several sessions, it returns to sign-in rather than guessing; choose the farm code you want.",

    glossaryTooManyReportsTerm: "Too many reports at once",
    glossaryTooManyReportsDef:
      "The farm runs only a few reports at the same time, so one busy screen cannot slow the app for "
      + "everyone. Over that, a report comes back asking you to try again shortly instead of waiting in "
      + "line. Nothing is recorded or lost — press retry on the Reports screen a moment later; it "
      + "re-runs with the same dates you picked. Each farm has its own allowance, so "
      + "another farm's reports never use up yours.",
    // #308/#356/#360
    glossaryAppConsentTerm: "Connecting an app",
    glossaryAppConsentDef:
      "Approving an outside app, such as an AI assistant, to act as you. You see what it asks for, untick what you "
      + "don't want, and confirm with <strong>Allow</strong>; it can never do more than your role. Every "
      + "connection asks for step-up confirmation, and unticking everything is the same as <strong>Cancel</strong>. When Cluckwork could fetch the app's details from its own website, the "
      + "screen shows <strong>Verified domain</strong> and that website's address; otherwise it says "
      + "<strong>Unverified app</strong>. Either way the app chose its own name. To give an app new permissions, connect it again and tick them: each new permission is marked <strong>New</strong>, and one your role cannot use is marked <strong>Not allowed for your role</strong> and cannot be ticked. To take a permission away, disconnect the app, then connect it again. "
      + "With a passkey (when passkeys can be used at this web address), the screen shows \"Use your passkey to confirm this action.\" above <strong>Allow</strong> (with <strong>Use password and authenticator code</strong> if you also have the app); with two-factor authentication alone, it asks for your password and a code; with neither, your password alone. For a passkey-only user where passkeys cannot be used, a warning explains why and <strong>Allow</strong> is disabled.",
    glossaryStepUpAuthTerm: "Step-up authentication",
    glossaryStepUpAuthDef:
      "An extra check on top of being signed in: before creating any user, resetting any user's password, "
      + "changing any user's role, changing a login email, disabling a user, re-enabling a user, resetting a "
      + "user's two-factor authentication, removing a user's passkeys, assigning a "
      + "worker to a flock, or removing a worker's flock assignment, the Users "
      + "screen asks you to confirm it's you right there in the dialog. It confirms it's really "
      + "you before handing out — or taking away — access. Display-name changes do not ask again. "
      + "With a passkey (when passkeys can be used at this web address), the dialog shows \"Use your passkey to confirm this action.\" above the action's normal button, and offers Use password and authenticator code if you also have the app. "
      + "With two-factor authentication on and no passkey, it asks for your password and an authenticator or recovery code; with neither, your password alone. "
      + "Where a passkey cannot be used, a passkey-only user sees a warning and the action button stays disabled. "
      + "Under Account › Security, Set up, Replace authenticator app, Regenerate, Turn off, Add passkey, and a passkey's Remove each use the same confirmation.",
    glossarySomethingWentWrongScreenTerm: "\"Something went wrong\" screen",
    glossarySomethingWentWrongScreenDef:
      "What a screen shows when it hits an error, instead of going blank. Saved data is safe — anything "
      + "you were still typing may need re-entering; tap Reload or Back to the dashboard. \"Error "
      + "details\" holds the message for a screenshot.",

    glossaryDailyEntryTerm: "Daily entry",
    glossaryDailyEntryDef: "One flock's day: eggs by grade, losses, deaths. Grading past the total raises it to match. Draft until submitted.",

    glossaryCaptureStatusTerm: "Capture status",
    glossaryCaptureStatusDef: "Whether each active flock has a daily entry for today. Morning collection shows one row per flock, missing ones first, and counts drafts as recorded. The list is paged inside the panel — six houses a page on a phone, eight on a wider screen — so every house is reachable; the progress bar and the houses-in count cover every house, not the page shown. No entry links to Daily entry for that flock and day.",

    glossaryLayRateStripScaleTerm: "Lay rate strip scale",
    glossaryLayRateStripScaleDef: "The Lay rate strip scales its bars to the largest fully recorded day. When no day in the window is fully recorded, it scales to the largest partial day instead and says \"partial days only\" so the bars are never read as full-farm output.",

    glossaryLayRateRangeTerm: "Lay rate range",
    glossaryLayRateRangeDef: "The window the Lay rate card plots: the last 7 or 14 finished days, or a custom range of two dates up to 14 days. The card draws one bar per day and nothing coarser, so a longer range is refused in the form rather than redrawn at another scale. The window always ends yesterday or earlier, the choice is remembered on this device, and the hen-day figure compares the chosen window with the window of the same length before it.",

    glossaryExpandedLayRateChartTerm: "Expanded lay rate chart",
    glossaryExpandedLayRateChartDef: "The Lay rate card's <strong>Expand</strong> control opens the same chart on a full screen, where <strong>Range</strong> offers the last 30 finished days or a <strong>Custom range…</strong> of up to 365, remembered separately from the card's own window. A map of the whole range sits above the daily bars with a box marking the days on screen: scrolling or swiping the bars moves the box, and pressing the map scrolls the window there. The pager buttons, Page Up and Page Down move the window without moving the selection. A range that fits on screen stretches its bars to fill the chart; a longer one keeps narrow bars and scrolls, opening on the newest day at the right edge. <strong>Back to dashboard</strong> or Escape closes it and returns focus to Expand.",

    glossaryLayRateFlockScopeTerm: "Lay rate flock scope",
    glossaryLayRateFlockScopeDef: "The Dashboard's Lay rate card can show All flocks or one chosen flock. The whole card follows the choice — the strip, completeness, the average and both hen-day comparison periods — and the figures come from the server, not from filtering the All flocks view. Other Dashboard panels do not change.",

    glossaryEggLotTerm: "Egg lot",
    glossaryEggLotDef:
      "A dated batch of sellable eggs of one grade, created by submitting an entry. Stock is the sum of "
      + "lots.",

    glossaryGradeTerm: "Grade",
    glossaryGradeDef: "A grading bucket (size, quality, or custom). Saleable grades can be sold.",

    glossaryLowStockFloorTerm: "Low-stock floor",
    glossaryLowStockFloorDef:
      "An optional per-grade warning point, in eggs, set by the Owner on Egg grades. When a grade's "
      + "available stock falls below its floor, Stock and the Dashboard flag it, including a grade that "
      + "has run out entirely. Restricted eggs do not count towards it — they cannot be sold. A grade with "
      + "no floor never warns, and a deactivated grade's floor is out of service until it is active again.",

    glossaryEggMovementLedgerTerm: "Egg movement ledger",
    glossaryEggMovementLedgerDef:
      "The line-by-line history behind an egg lot's balance: production in, sales out, corrections and "
      + "voids signed accordingly.",

    glossaryStockWriteOffTerm: "Stock write-off",
    glossaryStockWriteOffDef:
      "An Owner/Manager correction that removes lost eggs from a lot (breakage, spoilage, internal use) or "
      + "applies a recount, with a required reason. It changes only the lot's available count — the day's "
      + "production figures stay untouched. A recount can add eggs back up to what was previously written off.",
    glossaryFifoTerm: "FIFO",
    glossaryFifoDef: "\"First in, first out\" — sales and feed usage always take the oldest stock first.",
    glossaryWorkerSaleAllocationTerm: "Worker sale allocation",
    glossaryWorkerSaleAllocationDef:
      "The farm setting deciding whether a restricted plain Worker's sale confirmation draws only from their "
      + "assigned flocks (the default) or from the whole farm.",

    glossaryCullTerm: "Cull",
    glossaryCullDef: "Birds deliberately removed from a flock (sold, slaughtered, given away) — not deaths.",

    glossaryMortalityTerm: "Mortality",
    glossaryMortalityDef: "Deaths, recorded on the daily entry; lands in the bird ledger automatically at submit.",

    glossaryDepleteTerm: "Deplete",
    glossaryDepleteDef: "Mark a flock as having no birds left. History stays; reversible via Reactivate.",

    glossaryArchiveTerm: "Archive",
    glossaryArchiveDef: "Hide a finished flock from daily work. Reversible via Reactivate.",

    glossaryWithdrawalRestrictionTerm: "Withdrawal restriction",
    glossaryWithdrawalRestrictionDef:
      "A hold on eggs during a medication withholding period. Coming with medication tracking — nothing "
      + "sets restrictions yet, so manage withholding periods outside Cluckwork for now.",

    glossaryProductTerm: "Product",
    glossaryProductDef:
      "What you sell — an egg product points at a grade (its stock source) and carries a selling unit and "
      + "default price.",

    glossaryPackedUnitTerm: "Packed unit",
    glossaryPackedUnitDef:
      "How many eggs a dozen/tray/carton/case holds on your farm. Each sale line keeps the count it was "
      + "sold with.",
    glossaryCountingUnitTerm: "Counting unit",
    glossaryCountingUnitDef:
      "How much each tap of the Daily Entry − / + buttons counts — one egg, or a packed unit like a tray. "
      + "Farm default in Settings; your own pick on your Account screen. The buttons show the amount "
      + "(−30 / +30) when it isn't one.",

    glossarySalesLineTerm: "Sales line",
    glossarySalesLineDef:
      "One product on an order: a whole-number quantity in selling units, priced per unit, where the "
      + "price may have decimals. The eggs behind it are quantity × the unit's egg count. When an order "
      + "refreshes, editing ends if the order is no longer a draft or the line is gone. Unedited inputs "
      + "follow the refreshed line. If you have unsaved inputs and the fetched quantity or price changed, "
      + "your inputs stay visible and save is blocked. Choose reload line to replace both inputs with the "
      + "latest fetched values. Changes made after the last fetch are not detected here.",

    glossaryConfirmOrderTerm: "Confirm (order)",
    glossaryConfirmOrderDef: "Turns a draft order into a real sale and allocates stock. Undone only by voiding.",

    glossaryVoidOrderTerm: "Void (order)",
    glossaryVoidOrderDef:
      "Undo of a mistaken confirm — stock returns to the exact lots it came from. Needs a reason.",

    glossaryCancelOrderTerm: "Cancel (order)",
    glossaryCancelOrderDef: "Close a draft that never happened. No stock involved. The close link only hides the panel; use open to view it again.",

    glossaryListPriceTerm: "List price",
    glossaryListPriceDef:
      "The product's price at the moment a line was added, converted to the line's unit and rounded up "
      + "to the currency's smallest unit, kept with the line so a later price change "
      + "never rewrites a past order. \"No list price\" means there was nothing comparable to measure "
      + "against, which is a recorded fact. A line taken before the farm started keeping list prices shows "
      + "\"List price not recorded\" instead. That is missing information rather than an answer, so nobody "
      + "can say whether the line was discounted.",

    glossaryDiscountTerm: "Discount",
    glossaryDiscountDef:
      "How much a sale line sold under its own list price, shown per line and summed for the whole order "
      + "as an amount and a percent of the list value of the lines that have one. An order with lines but "
      + "no list price on any of them says so rather than reading as zero. When every one of those lines "
      + "predates list prices, it says the order predates that record, and one line that simply had no list "
      + "price rules that out. An order with no lines at all has nothing to measure, so it reads as a dash "
      + "in the Orders list, with no discount line on the order itself. This is different from the "
      + "order-level discount a seller can type in. Cluckwork works this one out for you, and nobody ever "
      + "enters it.",

    glossaryDiscountReasonTerm: "Discount reason",
    glossaryDiscountReasonDef:
      "Why an order was allowed to sell below list price: Volume, Damaged stock, Long-standing "
      + "customer, Manager approved, or Other. Asked for when you confirm an order that has a line "
      + "priced under list, and only then — an order sold at or above list takes no reason. Other "
      + "needs a note; the rest take one if you want to add it. An order confirmed before this "
      + "existed carries no reason, which means it was not recorded, not that nothing was given away.",

    glossaryDiscountCeilingTerm: "Discount ceiling",
    glossaryDiscountCeilingDef:
      "The largest discount a Sales or Worker user may put on one sale line. An owner sets it in Farm "
      + "settings as Maximum discount. An owner or manager can confirm an order that goes over it. A line "
      + "over the ceiling is marked Over maximum, and Confirm order stays blocked until the line is "
      + "repriced or an owner or manager confirms the order untouched. A farm with no ceiling set has no "
      + "limit. A ceiling of 0 is not the same as none, because it means nothing may be given away at all.",

    glossaryAboveListTerm: "Above list",
    glossaryAboveListDef: "A line sold for more than its own list price.",

    glossaryOutstandingTerm: "Outstanding",
    glossaryOutstandingDef:
      "What a confirmed order still owes, which is its total less every payment that has not been voided. "
      + "The Orders list shows it in its own Outstanding column, and Unpaid only narrows the list to the "
      + "orders still owing something, so a part-paid order counts as unpaid. A settled order reads Settled "
      + "rather than a zero. Draft, cancelled and voided orders show a dash, because payments attach to "
      + "confirmed orders only and so they have no outstanding amount. Voiding a payment makes the "
      + "outstanding amount grow back. Only Sales, Manager and owner users see this column.",

    glossaryEggsSoldTerm: "Eggs sold",
    glossaryEggsSoldDef:
      "Individual eggs sold on confirmed orders in the period — order lines in selling units × their "
      + "eggs-per-unit factor, egg lines only. The Reports page's Money tab shows the total next to "
      + "Revenue, with the split by grade.",

    // #1298 — the §19.3 feed-cost KPI. Zero-cost lots are said plainly: the
    // estimate rests on lot unit costs, and a lot without one contributes 0.
    glossaryFeedCostPerDozenTerm: "Feed cost per dozen",
    glossaryFeedCostPerDozenDef:
      "Feed recorded in the period over the eggs collected, × 12. Official entries only — the same eggs "
      + "the production report counts — and a period with no eggs shows a dash. Feed taken from a lot "
      + "with no unit cost adds zero, so the figure can read low. Shown in the Reports page's Money tab.",

    // #1297 — the two period rates. Both follow the Cracked and Dirty grades'
    // saleable setting via FromCounts, captured at submit time.
    glossarySellablePctTerm: "Sellable %",
    glossarySellablePctDef:
      "The period's eggs that became stock — hand-graded sellable eggs plus the cracked and dirty eggs "
      + "that resolved to a grade — over total eggs collected, × 100. It follows the Cracked and Dirty "
      + "grades' saleable setting, captured at submit time, so changing the checkbox never rewrites a "
      + "past day. Together with Egg loss % it adds up to 100; a period with no eggs shows a dash.",
    glossaryLossPctTerm: "Egg loss %",
    glossaryLossPctDef:
      "The period's eggs that never became stock — cracked, dirty and discarded, minus the cracked and "
      + "dirty eggs that resolved to a grade — over total eggs collected, × 100. It follows the Cracked "
      + "and Dirty grades' saleable setting, captured at submit time, so changing the checkbox never "
      + "rewrites a past day. Together with Sellable % it adds up to 100; a period with no eggs shows a dash.",
    // #1299 round-1 review — the in-app entry for the Hen-day % column, from
    // the GLOSSARY's Hen-day % section. Per #688 the term is the column's
    // label, and the definition names the label too.
    glossaryHenDayPctTerm: "Hen-day %",
    glossaryHenDayPctDef:
      "Eggs collected ÷ recorded hen-days × 100 (spec §19.3, amended by #780). A hen-day is one bird "
      + "alive for one day, counted from the bird ledger, with every movement taking effect from the next "
      + "day. The denominator counts only flocks that recorded the day, so the Hen-day % column shows a "
      + "dash — not 0 — when nobody recorded. The production report shows it per day and per flock (each "
      + "flock's eggs over its own recorded hen-days), and for the whole period as period eggs ÷ period "
      + "recorded hen-days — not an average of the daily percentages.",

    glossaryInventoryItemTerm: "Inventory item",
    glossaryInventoryItemDef:
      "A catalog entry for something you stock (feed, supplements…), with a fixed unit of measure.",

    glossaryInventoryLotTerm: "Inventory lot",
    glossaryInventoryLotDef: "One received batch of an item, with its own cost. On-hand = sum of lots.",

    glossaryInventoryMovementLedgerTerm: "Inventory movement ledger",
    glossaryInventoryMovementLedgerDef:
      "The append-only trail of every feed/supply stock change. Corrections are new rows, never edits.",

    glossaryWaterUsageTerm: "Water usage",
    glossaryWaterUsageDef:
      "What a flock drank on a day — direct amount or meter delta. On a phone, Log water opens the form and a row opens its details. Editable in place; flock/date fixed.",

    glossaryFeedUsageTerm: "Feed usage",
    glossaryFeedUsageDef: "What a flock ate on a day; drains lots FIFO and estimates cost from them. On a phone, Log feed opens the form and a row opens its details.",

    glossaryExpenseTerm: "Expense",
    glossaryExpenseDef: "Money spent by the farm. The period total includes unloaded rows. On a phone, Add expense opens the form and category management; a row opens its details and audit actions.",

    glossaryAdjustmentDiscardTerm: "Adjustment / Discard",
    glossaryAdjustmentDiscardDef:
      "Stock corrections against a lot, reason required. Discard = write-off (spoilage).",

    glossaryConnectedAppTerm: "Connected app",
    glossaryConnectedAppDef:
      "An outside app, such as an AI assistant, that a person on the farm allowed to act for them. It can do "
      + "only what that person can do. The audit log names the person, adds the app on the line below, and "
      + "can show only actions through connected apps. Connected apps lists the apps allowed to act as a person: on Account for your own, and on Setup for the Owner. Disconnect stops an app on its next request, for every connection the person approved for it. A password change or reset, or a change to the person's email or role, disconnects all of that person's apps. Allow connected apps, on the Owner's Connected apps page, turns them all off. An AI app connects at Cluckwork's address followed by /mcp. Its daily entries stay drafts until a person submits them, or an app allowed to submit them does. Feed use, water use, purchases and expenses it records count at once. It never sees free-text notes or written reasons.",
    glossaryRolesTerm: "Roles",
    glossaryRolesDef:
      "Admin (owner), Manager, Worker, Sales, Read-only — see \"Who can do what\". Workers record; "
      + "managers also correct and manage operational catalogs; owners manage Farm settings, branding, "
      + "and users; sales handles orders and payments; read-only just views.",

    glossaryFlockScopingTerm: "Flock scoping",
    glossaryFlockScopingDef:
      "A Worker's reads are limited to their assigned flocks plus farm-wide rows. Owner and Manager "
      + "are unrestricted. Workers with no assignment rows, or a farm-wide row, are unrestricted too. "
      + "An unassigned flock's detail returns 404. Creating a flock is always Owner/Manager, regardless "
      + "of scope.",

    glossaryLockedEntryTerm: "Locked (entry)",
    glossaryLockedEntryDef:
      "A submitted entry older than 7 days — closed to routine edits; admin adjust/void still works, except "
      + "while the flock is Archived or was Depleted before the entry's date.",

    glossaryAdjustEntryTerm: "Adjust (entry)",
    glossaryAdjustEntryDef:
      "Admin correction of a submitted entry. The corrected grades must add up to the corrected sellable count "
      + "exactly, the same rule Submit uses — an adjustment has no draft state to leave partly graded. Stock "
      + "and bird ledger reconcile automatically; sold eggs are untouchable; previous values stay visible. "
      + "Refused while the flock is Archived or was Depleted before the entry's date.",

    glossaryVoidEntryTerm: "Void (entry)",
    glossaryVoidEntryDef:
      "Admin undo of a whole submitted entry — lots empty, deaths reverse, entry preserved as Voided. "
      + "Refused once its eggs are sold, or while the flock is Archived or was Depleted before the entry's date.",

    glossaryFarmSettingsTerm: "Farm settings",
    glossaryFarmSettingsDef:
      "The farm's name, timezone, locale, currency and unit system, plus optional first day of week and "
      + "date/time formats — picked from a preset dropdown, or typed as a custom .NET format string. "
      + "Only owners open and edit Setup → Farm settings. Every authenticated role reads the formatting "
      + "and branding values through the farm account response.",

    glossaryCurrencyLockTerm: "Currency lock",
    glossaryCurrencyLockDef:
      "The farm currency stops being editable once anything has recorded an amount in it: a sale, a "
      + "payment, an expense, a priced product, or money spent on feed. The field shows locked with the "
      + "reason. Nothing already recorded is ever re-priced.",

    glossaryFarmLogoTerm: "Farm logo",
    glossaryFarmLogoDef:
      "Your own image in place of the Cluckwork mark in the sidebar, uploaded from Farm settings. PNG, "
      + "JPEG or WebP (2 MB by default), still images only; a simple mark or a wide wordmark reads best at "
      + "that size, while a detailed picture belongs on the farm banner. Stored as a rebuilt copy with "
      + "camera and location details stripped out.",

    glossaryFarmBannerTerm: "Farm banner",
    glossaryFarmBannerDef:
      "A second, independent image shown full-size on a splash screen right after signing in, once per "
      + "sign-in. It is separate from the farm logo above, and a farm can have a logo, a banner, both, or "
      + "neither. Same PNG/JPEG/WebP still-image rules, its own larger size limit (5 MB by default), "
      + "uploaded from Farm settings. The device that shows it caches the image after that splash, so on a "
      + "later visit it can also appear on the sign-in screen before a password is entered, but only while "
      + "the farm code field names that same farm. Typing or picking a different code hides it at once, and "
      + "a link that only names a farm code never shows its banner. If a farm code is later reassigned to "
      + "another farm, a device holding the previous holder's cached banner may still show it briefly, "
      + "until that device's next sign-in confirms which farm the code belongs to now. That is a stale "
      + "image on a device that already had it, never a new disclosure.",

    glossaryFarmPaletteTerm: "Farm palette",
    glossaryFarmPaletteDef:
      "The farm-wide accent colour, chosen by an owner in Farm settings. Separate from each person's own "
      + "light/night mode setting. A selection previews across the owner's app until saved or discarded."
      + " Remembered for each farm on each device, so it can appear on the sign-in screen before anyone "
      + "signs in; a device that remembers several farms shows the default until sign-in.",

    glossaryUiLanguageTerm: "UI language",
    glossaryUiLanguageDef:
      "The per-user language the interface is shown in — English, Español, or Tagalog — chosen from "
      + "Account → Preferences. English is the fallback for any screen not yet translated, whatever "
      + "language you picked. A device downloads a language the first time it switches to it, so that "
      + "first switch needs a connection.",

    // #356 — appended last so it doesn't reshuffle the rows above.
    glossaryDisabledUserTerm: "Disabled user",
    glossaryDisabledUserDef:
      "Revoked access, not deletion. A disabled user can't sign in, refresh, or get a step-up grant, and "
      + "every session they had open ends on its very next request. Re-enabling restores sign-in but not "
      + "those old sessions — anything issued before the disable never works again. The account's last "
      + "active Admin (owner) can't be disabled, and nobody can disable themselves.",

    // #1277
    glossaryTwoFactorAuthTerm: "Two-factor authentication",
    glossaryTwoFactorAuthDef:
      "Signing in with your password and a second proof from your phone: a code from your authenticator app, "
      + "or a recovery code without the phone. Turn it on in Account › Security, with Set up. Turning it on signs "
      + "out your other devices and connected apps."
      + " Every Owner must set up a passkey (where passkeys can be used) or two-factor authentication by a deadline shown on the Dashboard and Account screen (the banner names a passkey only where passkeys can be used, and Set up opens Account › Security when passkeys are on, or app set-up directly when passkeys are off). After it, Cluckwork shows only the Protect your account set-up screen until either is set up.",
    glossaryAuthenticatorAppTerm: "Authenticator app",
    glossaryAuthenticatorAppDef:
      "The app on your phone that shows a new 6-digit code every 30 seconds. Cluckwork appears in it with your "
      + "farm's name and your email.",
    glossaryAuthenticatorCodeTerm: "Authenticator code",
    glossaryAuthenticatorCodeDef:
      "The 6-digit code your authenticator app shows for Cluckwork. Each one works once, so after a refusal wait "
      + "for the next one.",
    glossaryRecoveryCodeTerm: "Recovery code",
    glossaryRecoveryCodeDef:
      "One of ten codes you get once, when you turn on two-factor authentication, for when you can't use your "
      + "phone. Each works once. Account › Security shows how many are left, and Regenerate replaces the set.",
    glossaryTurnOffTwoFactorTerm: "Turn off two-factor authentication",
    glossaryTurnOffTwoFactorDef:
      "Removing your own authenticator app, with Turn off in Account › Security. Your authenticator app and recovery "
      + "codes stop working, your other devices and connected apps are signed out, and you sign in with your "
      + "password only unless you still have a passkey. Anyone who has a passkey sees Turn off hidden where "
      + "passkeys cannot be used at this web address, because the authenticator app is the only usable second factor "
      + "here. While the Owner requirement is on, an Owner without a passkey can't turn it off; an Owner with a "
      + "passkey can turn it off where passkeys can be used here.",

    // #1280/#1443
    glossaryPasskeyTerm: "Passkey",
    glossaryPasskeyDef:
      "A way to prove it's you with your phone or computer: it checks your fingerprint, face or PIN, then proves "
      + "it holds a key made for your account. Like the authenticator app, it is a second factor and meets the "
      + "Owner requirement. Where passkeys are on at this web address, a passkey alone signs you in with the "
      + "farm code blank, finishes the second step after your password, and confirms step-up actions and "
      + "password changes. Add up to five in Account › Security, or from the one-time suggestion shown in this "
      + "browser after a password sign-in when you have no passkey (skipped for an Owner who already sees the "
      + "Owner-requirement notice). A passkey works only at the web address where "
      + "it was made. Where passkeys are off, Account › Security lists the ones you have with Remove only, and "
      + "a passkey-only user sees a warning with the confirmation button disabled where a passkey cannot be "
      + "used. While the Owner requirement is on, an Owner cannot remove their last passkey if they have no "
      + "authenticator app; another Owner can still remove an Owner's passkeys on the Users screen, separate "
      + "from resetting two-factor authentication.",
    glossaryResetTwoFactorTerm: "Reset two-factor authentication",
    glossaryResetTwoFactorDef:
      "An Owner removes another user's two-factor authentication so they can set it up again, for example "
      + "after losing their phone. Their authenticator app and recovery codes stop working, and every session "
      + "and connected app they had ends. Their next sign-in asks for the password only unless they still have "
      + "a passkey (removing passkeys is a separate action). Nobody can reset their own.",

    glossaryRepoNote:
      "Full spec-language definitions live in the repository's <code>specs/product/GLOSSARY.md</code>.",
  },
} as const;

export type Resources = typeof en;
