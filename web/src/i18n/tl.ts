// MACHINE-DRAFTED translation, PENDING NATIVE-SPEAKER REVIEW (#182 / epic #15). Keys mirror en.ts exactly.
//
// Translator notes:
// - sales.reference / sales.referenceOptional ("Reference" / "Reference
//   (opsyonal)") intentionally KEEP "Reference" as an English loanword — it is
//   the common term for a payment/transaction reference number in PH sales UIs,
//   not an untranslated oversight.
// - UI screen/label names referenced in prose (e.g. "(Customers page)" in
//   sales.addCustomerFirst) are kept in English, matching the actual on-screen
//   label, until that screen itself is externalized to the catalog (#182).
export const tl = {
  common: {
    swipeColumns: "I-swipe ang mga column ↔",
    swipeColumnsScrollRows: "I-swipe ang mga column ↔ · I-scroll ang mga hilera ↕",
    inspectorEmptyPrompt: "Pumili ng hilera para makita ang mga detalye",
    inspectorLabel: "Mga detalye ng {{entity}}",
    whatDoesTermMean: "Ano ang ibig sabihin ng “{{term}}”?",
    "recordHistory.createdBy": "Ginawa ni {{email}} noong {{at}}",
    "recordHistory.lastChangedBy": "Huling binago ni {{email}} noong {{at}}",
    "recordHistory.submittedAt": "Naisumite noong {{at}}",
    "recordHistory.confirmedAt": "Nakumpirma noong {{at}}",
    "recordHistory.viewHistoryLink": "Kasaysayan ng audit",
    "recordHistory.viewAdjustmentHistoryLink": "Kasaysayan ng pagsasaayos",
    recordHistoryHeader: "Kasaysayan",
    "relativeTime.today": "Ngayon",
    "relativeTime.yesterday": "Kahapon",
    "relativeTime.daysAgo": "{{count}} araw ang nakalipas",
    "relativeTime.weeksAgo": "{{count}} linggo ang nakalipas",
    "relativeTime.weeksAgo_one": "{{count}} linggo ang nakalipas",
    "relativeTime.monthsAgo": "{{count}} buwan ang nakalipas",
    "relativeTime.monthsAgo_one": "{{count}} buwan ang nakalipas",
    cancel: "Kanselahin",
    save: "I-save",
    close: "Isara",
    delete: "Burahin",
    edit: "I-edit",
    add: "Idagdag",
    confirm: "Kumpirmahin",
    loading: "Naglo-load…",
    working: "Gumagana…",
    workingHint:
      "Kapag may umiikot na indicator ang isang button, gumagana pa ang pag-save — hindi maitatala nang dalawang beses kahit pindutin itong muli.",
    retry: "subukan ulit",
    required: "Kailangan",
    optional: "Opsyonal",
    actions: "Mga Aksyon",
    search: "Maghanap",
    all: "Lahat",
    none: "Wala",
    yes: "Oo",
    no: "Hindi",
    // machine-drafted, flagged for native review
    clearFiltersButton: "I-clear ang mga filter",
  },
  auth: {
    loginNextHeading: "Susunod: aprubahan ang {{app}}",
    loginNextHeadingUnnamed: "Susunod: aprubahan ang isang app",
    loginNextHeadingVerified: "Susunod: aprubahan ang {{app}} mula sa {{domain}}",
    loginNextBody: "Pagkatapos mong mag-sign in, makikita mo ang hinihingi nito at pipiliin mo kung papayagan ito.",
    title: "Cluckwork",
    shellEyebrow: "Pamamahala ng poultry farm",
    shellTagline: "Araw-araw na entry · Stock · Sales",
    loginShellFooter: "Kinikilala ng farm code kung aling farm ang iyong sinasabihan.",
    setPasswordShellFooter: "Itakda ang iyong password bago pumasok sa farm.",
    // machine-drafted (#532) — pending native review.
    farmCode: "Code ng bukid",
    recentFarms: "Mga kamakailang bukid",
    // #587 (machine-drafted, pending native review) — the per-entry destructive control and its confirmation dialog.
    forgetFarm: "Kalimutan ang {{farmCode}}",
    forgetFarmTitle: "Gusto mong kalimutan ang {{farmCode}}?",
    forgetFarmBody:
      "Aalis nito ang {{farmCode}} sa mga kamakailang bukid sa device na ito. Hindi binabago nito ang iyong account o ibang setting ng device.",
    forgetFarmConfirm: "Kalimutan ang bukid",
    farmFromLink: "Nagsa-sign in sa bukid: {{farmCode}}",
    unknownFarmCode: "Hindi nakikilala ang code ng bukid na iyon. Suriin ito at subukang muli.",
    farmSuspended: "Suspendido ang bukid na ito. Makipag-ugnayan sa iyong administrator.",
    email: "Email",
    password: "Password",
    signIn: "Mag-sign in",
    signingIn: "Nagsa-sign in…",
    secondFactorTitle: "Ilagay ang iyong authenticator code",
    secondFactorIntro:
      "Buksan ang authenticator app sa iyong phone at ilagay ang 6-digit na code na ipinapakita nito para sa Cluckwork. Kung wala ang iyong phone, ilagay ang isa sa iyong mga recovery code.",
    secondFactorCode: "Authenticator code o recovery code",
    secondFactorSubmit: "I-verify",
    secondFactorVerifying: "Vine-verify…",
    secondFactorBack: "Bumalik sa pag-sign in",
    // #1285 — pag-sign in gamit ang passkey at ang passkey sa ikalawang hakbang.
    farmCodeHint: "Kailangan kasama ng iyong password.",
    passkeySignIn: "Mag-sign in gamit ang passkey",
    passkeyFarmCodeOptional: "Puwedeng iwanang blangko ang code ng bukid kapag passkey ang gamit.",
    passkeySignInCancelled: "Kinansela ang pag-sign in gamit ang passkey. Subukan ulit o gamitin ang iyong password.",
    passkeyLimited_one:
      "Masyadong maraming hiling ng passkey mula sa network na ito. Subukan ulit pagkalipas ng {{count}} minuto, o gamitin ang iyong password.",
    passkeyLimited_other:
      "Masyadong maraming hiling ng passkey mula sa network na ito. Subukan ulit pagkalipas ng {{count}} minuto, o gamitin ang iyong password.",
    passkeySecondTitle: "I-verify ang iyong pag-sign in",
    passkeySecondIntro: "Gumamit ng passkey para matapos ang pag-sign in.",
    passkeySecondConfirmed: "{{farm}} · Nakumpirma ang password",
    passkeySecondSubmit: "Gumamit ng passkey",
    passkeySecondUseCode: "Gumamit ng authenticator code",
    passkeySecondOnly: "Walang naka-set up na authenticator app. Hindi sapat ang password lang para matapos ang pag-sign in.",
    passkeySecondOff:
      "Naka-off ang mga passkey sa web address na ito, at walang authenticator app ang iyong account. Hilingin sa isang Owner ng iyong farm na alisin ang iyong mga passkey, saka mag-sign in gamit ang iyong password.",
    passkeySecondCancelled: "Kinansela ang pagsuri gamit ang passkey. Subukan ulit.",
    passkeySecondIpHost: "Hindi gumagana ang mga passkey sa IP address. Buksan ang Cluckwork sa web address ng iyong farm para magamit ang iyong passkey.",
    passkeyRenewing: "Kumukuha ng bagong hiling ng passkey…",
    passkeySecondUnsupported: "Hindi makagamit ng passkey ang browser na ito. Gumamit ng ibang browser o device.",
    passkeyBrowserFailed: "Hindi nagamit ng browser o device na ito ang passkey. Subukan ulit, o gumamit ng ibang paraan para mag-sign in.",
    passkeyStepUpBrowserFailed: "Hindi nagamit ng browser o device na ito ang passkey. Subukan ulit.",
    passkeyStepUpIntro: "Gamitin ang iyong passkey para kumpirmahin ang aksyong ito.",
    passkeyStepUpUsePasswordCode: "Gumamit ng password at authenticator code",
    passkeyStepUpOnly: "Walang naka-set up na authenticator app. Hindi makukumpirma ng password lang ang aksyong ito.",
    passkeyStepUpCancelled: "Kinansela ang pagsuri gamit ang passkey. Walang nabago.",
    passkeyStepUpOff:
      "Naka-off ang mga passkey sa web address na ito, at walang authenticator app ang iyong account. Buksan ang Cluckwork sa isang web address kung saan naka-on ang mga passkey, o hilingin sa isang Owner na alisin ang iyong mga passkey.",
    // #1444 — minsang mungkahi ng passkey pagkatapos mag-sign in gamit ang password.
    passkeySuggestionTitle: "Mag-sign in nang mas mabilis gamit ang passkey",
    passkeySuggestionBody: "Gamitin ang iyong fingerprint, mukha o PIN ng device sa halip na mag-type ng password.",
    passkeySuggestionFallback: "Magagamit mo pa rin ang iyong password.",
    passkeySuggestionFallbackWithApp: "Magagamit mo pa rin ang iyong password kasama ng authenticator code.",
    passkeySuggestionCreate: "Gumawa ng passkey",
    passkeySuggestionNotNow: "Hindi muna",
    passkeySuggestionShellFooter: "Puwede kang magdagdag ng passkey anumang oras sa Account › Seguridad.",
    secondFactorIncorrect:
      "Hindi gumana ang code na iyon. Kung kagagamit mo lang nito, hintayin ang susunod.",
    secondFactorClockHint:
      "Hindi pa rin gumagana? Tiyaking awtomatikong itinatakda ng iyong phone ang oras.",
    secondFactorKeyUnavailable:
      "Hindi masuri ngayon ang mga authenticator code ng account na ito. Ilagay ang isa sa iyong mga recovery code.",
    secondFactorExpired: "Nag-expire ang iyong pag-sign in. Mag-sign in muli.",
    secondFactorThrottled:
      "Sobrang dami ng maling authenticator code para sa account na ito. Gumamit ng recovery code o subukan ulit mamaya.",
    secondFactorThrottledMinutes_one:
      "Sobrang dami ng maling authenticator code para sa account na ito. Gumamit ng recovery code o subukan ulit pagkalipas ng {{count}} minuto.",
    secondFactorThrottledMinutes_other:
      "Sobrang dami ng maling authenticator code para sa account na ito. Gumamit ng recovery code o subukan ulit pagkalipas ng {{count}} minuto.",
    secondFactorThrottledHours_one:
      "Sobrang dami ng maling authenticator code para sa account na ito. Gumamit ng recovery code o subukan ulit pagkalipas ng {{count}} oras.",
    secondFactorThrottledHours_other:
      "Sobrang dami ng maling authenticator code para sa account na ito. Gumamit ng recovery code o subukan ulit pagkalipas ng {{count}} oras.",
    secondFactorRequired: "Ilagay ang code mula sa iyong authenticator app, o isang recovery code.",
    stepUpRetry: "Hindi ito natuloy. Hintayin ang susunod na code mula sa iyong authenticator app at subukan ulit.",
    invalidCredentials: "Mali ang email o password.",
    credentialsSuperseded: "Nagbago ang iyong mga kredensyal. Mag-sign in muli.",
    accountDisabled: "Na-disable ang iyong account.",
    // #532 — per-farm refresh cookie: several farms hold sessions in this
    // browser. Machine-drafted (#182) — pending native review.
    farmSelectionRequired:
      "May mga session para sa ilang bukid sa browser na ito. Pumili ng bukid at mag-sign in.",
    tooManyAttempts:
      "Sobra na ang subok sa pag-sign in. Maghintay ng ilang minuto at subukan ulit.",
    apiDown: "Hindi makapag-sign in. Gumagana ba ang API?",
    // machine-drafted (#182) — pending native review.
    credentialsTooLong: "Sobrang haba niyan — tingnan ang iyong email at password.",
    noAdminYet:
      "Wala pang administrator. Hindi pa natatapos ang paunang setup ng farm "
      + "na ito, kaya wala pang administrator account na maaaring gamitin sa "
      + "pag-sign in.",
    noAdminYetHint:
      "Hilingin sa kung sino ang nag-set up ng server na ito na gawin ang unang "
      + "administrator. Nasa README ng proyekto ang mga hakbang sa setup.",
    // machine-drafted (#283) — pending native review.
    setPasswordHeading: "Itakda ang iyong password",
    setPasswordHint:
      "Ito ang iyong unang pag-sign in. Magtakda ng bagong password para "
      + "magpatuloy — hindi na gagana ang pansamantalang password pagkatapos nito.",
    temporaryPasswordLabel: "Pansamantalang password",
    setPasswordNewLabel: "Bagong password (min {{min}} karakter)",
    setPasswordConfirmLabel: "Kumpirmahin ang bagong password",
    setPasswordButton: "Itakda ang password",
    setPasswordSubmitting: "Itinatakda ang password…",
    setPasswordSignOut: "Mag-sign out",
    setPasswordMismatchError: "Hindi magkatugma ang mga bagong password.",
    setPasswordTooShortError: "Dapat hindi bababa sa {{min}} karakter ang bagong password.",
  },
  connect: {
    title: "Hayaan ang {{app}} na kumilos bilang ikaw?",
    titleMore: "Hayaan ang {{app}} na gumawa ng higit pa?",
    titleReconnect: "Ikonektang muli ang {{app}}?",
    unnamedApp: "Isang app na walang pangalan",
    unverified: "Hindi beripikadong app",
    verifiedDomain: "Beripikadong domain: {{domain}}",
    signedInAs: "Naka-sign in bilang",
    returnsHere: "Babalik sa computer na ito",
    returnsTo: "Babalik sa {{host}}",
    scopesLabel: "Hinihingi nito",
    scopeRead: "Basahin ang datos ng bukid",
    scopeReadLine: "Mga flock, stock, tala at benta",
    scopeWrite: "Itala ang araw-araw na tala",
    scopeSubmit: "Isumite ang araw-araw na tala",
    scopeSubmitLine: "Inilalagay sa stock ang mga itlog ng araw",
    scopeOperations: "Itala ang gawain sa bukid",
    scopeOperationsLine: "Paggamit ng pakain, paggamit ng tubig at pagbili ng imbentaryo",
    scopeExpenses: "Itala ang mga gastos",
    scopeBlocked: "Hindi pinapayagan ng role mo",
    scopeNew: "Bago",
    scopeHad: "Pinayagan na",
    chooseScopes: "Alisin ang tsek sa pahintulot na ayaw mong ibigay.",
    noSelection: "Walang may tsek. Piliin ang {{cancel}} para bumalik sa app nang hindi ito ikinokonekta.",
    acts: "Kumikilos bilang ikaw, gamit lang ang access mo",
    roleSr: "Ang role mo:",
    password: "Ang kasalukuyan mong password",
    allow: "Payagan",
    cancel: "Kanselahin",
    wrongPassword: "Mali ang password. Walang naikonekta.",
    tooManyAttempts: "Masyadong maraming subok. Maghintay ng ilang minuto at subukang muli.",
    failed: "May nangyaring mali, at walang naikonekta. Subukang muli.",
    undo: "Mananatili ang access ng mga koneksyong pinayagan mo dati hanggang piliin mo ang Idiskonekta sa Account › Mga nakakonektang app.",
    details: "Mga detalye",
    detailsActs: "Kumikilos ito bilang ikaw, kaya hindi ito makakagawa ng higit sa kaya mo.",
    detailsReadAll: "Mababasa nito ang datos ng bukid para sa bawat flock.",
    detailsReadSome: "Mababasa lang nito ang datos ng bukid para sa mga flock na naka-assign sa iyo: {{flocks}}.",
    detailsWriteAll: "Makakapagtala ito para sa alinmang flock.",
    detailsWriteSome: "Makakapagtala lang ito para sa mga flock na naka-assign sa iyo: {{flocks}}.",
    detailsPurchases: "Hindi nakatali sa isang flock ang pagbili ng imbentaryo: nadaragdag ito sa imbentaryo ng buong bukid.",
    detailsAtOnce: "{{permissions}}: agad na bumibilang ang itinatala nito, gaya sa Cluckwork. Itinatama ito ng Admin o Manager sa Cluckwork.",
    detailsName: "Ang {{app}} ang pumili ng sarili nitong pangalan. Hindi ito sinusuri ng Cluckwork, kaya payagan lang ito kung kasisimula mo pa lang ikonekta ang {{app}}.",
    detailsNameVerified: "Mismong ang Cluckwork ang kumuha ng mga detalye ng app na ito mula sa {{url}}, kaya galing ang mga ito sa may hawak ng address na iyon sa {{domain}}. Pero ang {{app}} pa rin ang pumili ng sarili nitong pangalan, kaya payagan lang ito kung kasisimula mo pa lang ikonekta ang {{app}}.",
    detailsReturnHere: "Pagkatapos, babalik ang browser mo sa {{host}}, isang address sa computer na ito.",
    detailsReturnTo: "Pagkatapos, pupunta ang browser mo sa {{host}}.",
    detailsLoopbackVerified: "Hindi masisiguro ng {{domain}} kung aling programa sa computer na ito ang tatanggap nito.",
    detailsScopes: "Saklaw ng pagbasa ang mga flock, stock, araw-araw na tala, customer, order at bayad.",
    notYou: "Hindi ikaw? Mag-sign out",
    refusedTitle: "Walang dapat aprubahan",
    offTitle: "Naka-off ang mga nakakonektang app",
    offBody: "Hindi pinapayagan ng bukid na ito ang mga nakakonektang app. Magtanong sa isang Owner.",
    refusedBody: "Nag-expire o hindi wasto ang kahilingang ito, kaya walang naikonekta. Magsimulang muli mula sa app.",
    refusedButton: "Pumunta sa Cluckwork",
    loading: "Nilo-load ang kahilingan…",
    leaving: "Bumabalik sa app…",
  },
  account: {
    eyebrow: "Personal na kagustuhan",
    preferences: "Mga Kagustuhan",
    language: "Wika",
    languageHint: "Ang wikang gagamitin sa interface, para lang sa iyo.",
    languageNeedsConnection: "Wala pa ang {{language}} sa device na ito. Kumonekta sa internet nang isang beses para lumipat dito.",
    languageSavedReload: "Naka-save na ang {{language}} para sa iyo, pero hindi ito na-load ng page na ito. Piliin ang I-reload para lumipat dito.",
    languageReload: "I-reload",
    languageSaveFailed: "Hindi ma-save ang {{language}}. Tingnan ang iyong koneksyon, saka piliin ang Subukan Ulit.",
    languageTryAgain: "Subukan Ulit",
    stepperUnit: "Yunit ng pagbilang sa Daily Entry",
    stepperUnitHint:
      "Kung magkano ang ibinibilang ng mga +/− na button ng Daily Entry, para lang sa iyo — "
      + "pumili ng pack unit tulad ng Tray para magbilang bawat tray sa halip na bawat itlog, "
      + "o sundin ang default ng bukid.",
    stepperUnitFarmDefaultOption: "Default ng bukid ({{unit}})",
    stepperUnitSaveFailed: "Hindi na-save — hindi nabago ang iyong yunit ng pagbilang.",

    // machine-drafted (#182) — pending native review. Task 25 (B4): the rest
    // of AccountPage. Keys mirror en.ts exactly, including {{role}}/{{min}}
    // placeholders and the <strong> tag in roleLine.
    // "Account" kept as an English loanword (same treatment as
    // sales.reference above) — the common term in PH tech UIs; flag for
    // native review to confirm rather than assume.
    heading: "Account",
    roleLine: "Naka-sign in ka gamit ang tungkuling <strong>{{role}}</strong>.",
    changePasswordHeading: "Palitan ang password",
    changePasswordHint:
      "Kapag pinalitan mo ang iyong password, ma-si-sign out ka sa lahat "
      + "ng ibang device — mananatiling naka-sign in ang device na ito.",
    currentPasswordLabel: "Kasalukuyang password",
    newPasswordLabel: "Bagong password (min {{min}} na karakter)",
    confirmPasswordLabel: "Kumpirmahin ang bagong password",
    changePasswordButton: "Palitan ang password",
    passwordMismatchError: "Hindi magkatugma ang mga bagong password.",
    passwordTooShortError: "Dapat hindi bababa sa {{min}} na karakter ang bagong password.",
    passwordChangedMessage: "Napalitan ang password. Na-sign out na ang ibang mga device.",
    changePasswordPasskeyHint: "Kukumpirmahin mo gamit ang iyong passkey.",

    // #1277 — ang Security section: ang sariling two-factor authentication ng user.
    securityHeading: "Seguridad",
    twoFactorHeading: "Two-factor authentication",
    twoFactorHint: "Magdagdag ng code mula sa iyong authenticator app kapag nagsa-sign in ka.",
    twoFactorOn: "Naka-on",
    twoFactorOff: "Naka-off",
    twoFactorOffHint: "Password lang ang gamit mo sa pag-sign in.",
    setUpButton: "I-set up",
    statusLoadFailed: "Hindi ma-load ang iyong two-factor authentication.",
    statusRetry: "Subukan ulit",
    recoveryCodesHeading: "Mga recovery code",
    recoveryCodesLeft_one: "{{count}} code ang natitira",
    recoveryCodesLeft_other: "{{count}} code ang natitira",
    recoveryCodesCaption: "Isang beses gumagana ang bawat code kung hindi mo magamit ang iyong authenticator app.",
    recoveryCodesLow_one: "{{count}} recovery code na lang ang natitira sa iyo. Mag-save ng bagong set bago mo ito kailanganin.",
    recoveryCodesLow_other: "{{count}} recovery code na lang ang natitira sa iyo. Mag-save ng bagong set bago mo ito kailanganin.",
    regenerateButton: "Gumawa ulit",
    replaceHint: "Bagong phone? Ilipat ang Cluckwork sa authenticator app nito.",
    replaceButton: "Palitan ang authenticator app",
    turnOffHint: "Alisin ang dagdag na code sa pag-sign in.",
    turnOffButton: "I-off",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication:
    // the setup screen past the deadline, the deadline banner, and Turn off while required.
    ownerProtectHeading: "Protektahan ang iyong account",
    requiredBody: "Kailangang gumamit ng two-factor authentication ang bawat Owner. I-set up ito ngayon para patuloy mong magamit ang Cluckwork. Kailangan mo ang iyong password at isang authenticator app sa iyong phone.",
    requiredBodyWithPasskey: "Kailangang mag-set up ng passkey o two-factor authentication ang bawat Owner. Mag-set up ng isa ngayon para patuloy mong magamit ang Cluckwork.",
    ownerPasskeyHeading: "Passkey",
    ownerPasskeyHint: "Gamitin ang iyong fingerprint, mukha o PIN ng device.",
    ownerSetUpPasskeyButton: "Mag-set up ng passkey",
    ownerAppHint: "Gumamit ng mga code mula sa isang authenticator app.",
    ownerSetUpAppButton: "I-set up ang two-factor authentication",
    ownerEitherOptionCaption: "Alinman sa dalawang opsyon ay nakakatugon sa kinakailangan. Puwede mong i-set up pareho.",
    requiredSignOut: "Mag-sign out",
    deadlineBanner: "Kailangang gumamit ng two-factor authentication ang bawat Owner. I-set up ito hanggang {{deadline}}.",
    deadlineBannerWithPasskey: "Kailangang mag-set up ng passkey o two-factor authentication ang bawat Owner. I-set up ito hanggang {{deadline}}.",
    turnOffRequired: "Hindi mo puwedeng i-off ang iyong huling factor. Mag-set up muna ng passkey.",
    turnOffRequiredNoPasskey: "Kailangang naka-on ang two-factor authentication ng bawat Owner, kaya hindi mo ito puwedeng i-off.",
    turnOffRequiredPasskeysOff: "Hindi magagamit ang mga passkey sa web address na ito, kaya ang authenticator app lang ang pangalawang hakbang na gumagana rito at hindi ito maaaring i-off.",
    turnOffHintWithPasskeys: "Magagamit pa rin ang iyong mga passkey pagkatapos mong i-off ang two-factor authentication.",
    setUpTitle: "I-set up ang two-factor authentication",
    setUpBody: "Idaragdag mo ang Cluckwork sa isang authenticator app sa iyong phone, tapos kukumpirmahin mo ang isang code mula rito.",
    replaceTitle: "Palitan ang iyong authenticator app?",
    replaceBody: "Gumagana pa rin ang kasalukuyan mong authenticator app hanggang makumpirma mo ang code mula sa bago.",
    regenerateTitle: "Gumawa ulit ng mga recovery code?",
    regenerateBody: "Papalitan ng bagong set ang lahat ng code na na-save mo dati. I-save ang mga bagong code pagkatapos ng hakbang na ito.",
    turnOffTitle: "I-off ang two-factor authentication?",
    turnOffBody: "Password lang ang gagamitin mo sa pag-sign in. Kailangang mag-sign in ulit ng iba mo pang device at mga connected app.",
    turnOffBodyWithPasskeys: "Gagana pa rin ang iyong mga passkey, at hindi ka na hihingan ng authenticator code. Kailangang mag-sign in ulit ng iba mo pang device at mga connected app.",
    proofHintPassword: "Ilagay ang iyong password para kumpirmahin ang pagbabagong ito.",
    proofHint: "Ilagay ang iyong password at isang code mula sa iyong authenticator app, o isang recovery code, para kumpirmahin ang pagbabagong ito.",
    continueButton: "Magpatuloy",
    flowEyebrow: "Account / Seguridad",
    enrolHeading: "I-set up ang two-factor authentication",
    replaceHeading: "Palitan ang iyong authenticator app",
    scanHeading: "Idagdag ang Cluckwork",
    scanHint: "Buksan ang iyong authenticator app at i-scan ang QR code na ito.",
    qrLabel: "QR code para idagdag ang Cluckwork sa iyong authenticator app",
    cannotScan: "Hindi ma-scan ang QR code?",
    keyHint: "Sa iyong authenticator app, magdagdag ng set-up key para sa Cluckwork.",
    copyKeyButton: "Kopyahin ang key",
    keyCopied: "Nakopya ang key.",
    openInAppLink: "Buksan sa iyong authenticator app",
    confirmHeading: "Kumpirmahin ang isang code",
    confirmHint: "Ilagay ang code para sa Cluckwork mula sa iyong authenticator app.",
    codeLabel: "Authenticator code",
    signOutWarning: "Kailangang mag-sign in ulit ng iba mo pang device at mga connected app.",
    confirmButton: "Kumpirmahin ang code",
    codeIncorrect: "Hindi gumana ang code na iyon. Subukan ang susunod na code sa iyong app.",
    codeIncorrectAttempts_one: "Hindi gumana ang code na iyon. Subukan ang susunod na code sa iyong app. {{count}} subok na lang.",
    codeIncorrectAttempts_other: "Hindi gumana ang code na iyon. Subukan ang susunod na code sa iyong app. {{count}} subok na lang.",
    setUpExpired: "Nag-expire ang set-up na ito. Magsimula ulit para makakuha ng bagong QR code.",
    setUpSessionChanged: "Nagbago ang iyong sign-in, kaya natapos ang set-up na ito. Magsimula ulit para makakuha ng bagong QR code.",
    setUpTooManyAttempts: "Sobrang daming maling code. Magsimula ulit para makakuha ng bagong QR code.",
    startAgainButton: "Magsimula ulit",
    codesHeading: "I-save ang iyong mga recovery code",
    codesOn: "Naka-on na ang two-factor authentication.",
    codesReplaced: "Papalitan ng mga ito ang dati mong mga code. Hindi na gumagana ang mga lumang code.",
    codesHint: "Gumamit ng isa kung hindi mo magamit ang iyong authenticator app. Isang beses gumagana ang bawat code. Hindi mo na ito makikita ulit.",
    codesListLabel: "Mga recovery code",
    copyCodesButton: "Kopyahin lahat ng code",
    codesCopied: "Nakopya ang mga code. Itago ang mga ito sa ligtas na lugar.",
    copyFailed: "Hindi makopya. Piliin ang text at ikaw na ang kumopya.",
    downloadButton: "I-download ang mga code",
    codesDownloaded: "Nagsimula ang download. Tingnan ang file bago ka umalis.",
    codesFileTitle: "Mga recovery code ng Cluckwork para kay {{email}}",
    codesLockedHint: "I-save ang mga code, tapos lagyan ng tsek ang kahon para matapos.",
    savedCheckbox: "Na-save ko ang aking mga recovery code sa ligtas na lugar.",
    doneButton: "Tapos na",
    codesDroppedNotice: "Inalis ang iyong mga recovery code dahil nagbago ang session sa ibang tab. Gamitin ang Gumawa ulit sa Account screen para sa bagong set.",
    replacedMessage: "Naka-set up na ang bago mong authenticator app. Hindi na gumagana ang luma.",
    turnedOffMessage: "Naka-off na ang two-factor authentication.",
    codesMissing: "May nangyaring mali, at walang dumating na recovery code. Gumawa ulit para makakuha ng bagong set.",
    regenerateNotEnabled: "Hindi naka-on ang two-factor authentication sa iyong account, kaya wala itong recovery code na papalitan.",
    // #1284 — the Security section's passkeys (#1283 "Account / Security A" and "Registration A").
    passkeysHeading: "Mga passkey",
    passkeysHint: "Mag-sign in gamit ang iyong fingerprint, mukha o PIN ng device.",
    passkeysOffHint: "Naka-off ang mga passkey sa web address na ito. Puwede kang mag-alis ng passkey, pero hindi magdagdag.",
    passkeysCount: "{{count}} sa {{max}} passkey",
    passkeysLimit: "May {{max}} passkey ka na. Mag-alis muna ng isa bago magdagdag ng iba.",
    passkeysMultiAddress: "Gumagana lang ang passkey sa web address kung saan ito ginawa.",
    passkeysEmpty: "Wala ka pang passkey.",
    passkeysLoadFailed: "Hindi ma-load ang iyong mga passkey.",
    passkeyDefaultName: "Passkey",
    passkeyCreatedLabel: "Ginawa noong",
    passkeySynced: "Naka-sync sa iba mo pang device",
    addPasskeyButton: "Magdagdag ng passkey",
    renameButton: "Palitan ang pangalan",
    removeButton: "Alisin",
    addPasskeyTitle: "Magdagdag ng passkey",
    addPasskeyBody: "Una, kumpirmahin na ikaw ito.",
    renamePasskeyTitle: "Palitan ang pangalan ng passkey",
    renamePasskeyBody: "Pumili ng pangalang makikilala mo.",
    saveNameButton: "I-save ang pangalan",
    removePasskeyTitle: "Alisin ang passkey?",
    removePasskeyBody: "Hindi mo na magagamit ang passkey na ito para mag-sign in.",
    removePasskeyButton: "Alisin ang passkey",
    passkeySessionWarning: "Kailangang mag-sign in ulit ng ibang device at mga connected app. Mananatiling naka-sign in ang device na ito.",
    passkeyRemovedMessage: "Inalis ang passkey. Kailangang mag-sign in ulit ng ibang device at mga connected app.",
    createPasskeyHeading: "Gumawa ng passkey",
    createPasskeyHint: "Hihilingin ng iyong phone o computer na kumpirmahin mo gamit ang iyong fingerprint, mukha o PIN.",
    passkeyNameLabel: "Pangalan ng passkey",
    passkeyNameHint: "Pumili ng pangalang makikilala mo.",
    passkeyNameRequired: "Maglagay ng pangalan.",
    passkeyDeviceName: "Naka-save sa iyong device bilang {{email}} ({{farm}}).",
    createPasskeyButton: "Gumawa ng passkey",
    tryAgainButton: "Subukan ulit",
    passkeyWaiting: "Tapusin ang paggawa ng passkey sa iyong browser.",
    passkeyCancelled: "Kinansela ang paggawa ng passkey. Walang nadagdag na passkey.",
    passkeyExists: "May passkey na para sa iyong account ang device na ito.",
    passkeyFailed: "Hindi magawa ang passkey. Subukan ulit.",
    passkeyCreatedHeading: "Nagawa ang passkey",
    passkeyReady: "Handa nang gamitin ang {{name}}.",
    passkeyReadyHint: "Sinusuri ng iyong device ang iyong fingerprint, mukha o PIN kapag ginamit mo ang passkey na ito.",
    passkeyManageHint: "Puwede mo itong palitan ng pangalan o alisin sa Account / Seguridad.",
    passkeyUnsupportedHeading: "Hindi makagawa ng passkey dito",
    passkeyUnsupported: "Hindi sinusuportahan ng browser o device na ito ang mga passkey.",
    passkeyUnsupportedHint: "Subukan ang suportadong browser o ibang device.",
    backToSecurityButton: "Bumalik sa Seguridad",
    passkeyLastFactor: "Hindi maalis ang iyong huling factor. Mag-set up muna ng isa pang passkey o ng authenticator app.",
    passkeyLastFactorOff:
      "Hindi maalis ang iyong huling factor dito. Buksan ang Cluckwork sa isang web address kung saan naka-on ang mga passkey, o hilingin sa ibang Owner na alisin ang iyong mga passkey.",
    passkeyBackupSuggestion: "Magdagdag ng pangalawang passkey o mag-set up ng authenticator app para may isa ka pang paraan sa pagpasok.",
  },
  // #799 — Connected apps: the Account panel and the Owner's farm-wide page.
  connectedApps: {
    heading: "Mga nakakonektang app",
    hint: "Mga app na pinayagan mong kumilos bilang ikaw. Ang kaya mo lang ang kaya ng bawat isa.",
    count: "{{count}} nakakonektang app ang puwedeng kumilos bilang ikaw.",
    count_one: "{{count}} nakakonektang app ang puwedeng kumilos bilang ikaw.",
    empty: "Walang nakakonektang app. Lalabas dito ang app na papayagan mong kumilos bilang ikaw.",
    nudge: "Hindi nagamit ang {{app}} sa loob ng {{days}} araw. Idiskonekta ito kung hindi mo na ito ginagamit.",
    inUse: "Ginagamit",
    notUsedYet: "Hindi pa nagagamit",
    idle: "Hindi nagamit sa loob ng {{days}} araw",
    can: "Kaya",
    connected: "Ikinonekta",
    lastUsed: "Huling ginamit",
    disconnect: "Idiskonekta",
    disconnectApp: "Idiskonekta ang {{app}}",
    disconnectPersonApp: "Idiskonekta ang {{app}} ni {{person}}",
    confirmTitle: "Idiskonekta ang {{app}}?",
    confirmBody: "Hihinto ang {{app}} sa susunod nitong kahilingan. Para magamit ulit, ikonekta itong muli gamit ang password mo.",
    confirmBodyOwner: "Hihinto ang {{app}} para kay {{person}} sa susunod nitong kahilingan. Mananatili ang sign-in ni {{person}} at puwede niya itong ikonektang muli.",
    disconnected: "Na-diskonekta ang {{app}}. Hihinto ito sa susunod nitong kahilingan.",
    failed: "Hindi na-diskonekta ang {{app}}. Subukang muli.",
    loadFailed: "Hindi ma-load ang mga nakakonektang app. I-reload ang page para subukang muli.",
    farmEyebrow: "Buong bukid",
    farmHint: "Bawat app na ikinonekta ng sinuman sa bukid na ito. Mas kaunti ang nagagawa ng pag-diskonekta ng isa kaysa sa pag-disable sa tao, na mananatiling naka-sign in at puwedeng ikonekta itong muli.",
    person: "Tao",
    everyone: "Lahat",
    app: "App",
    connections: "{{count}} koneksyon",
    connections_one: "{{count}} koneksyon",
    people: "{{count}} tao",
    people_one: "{{count}} tao",
    farmCount: "{{connections}}, {{people}}",
    allowLabel: "Payagan ang mga nakakonektang app",
    allowHint: "Kapag naka-off: tinatanggihan ang mga bagong koneksyon, at hihinto ang mga nakakonektang app sa susunod nilang kahilingan.",
    allowOn: "Naka-on ang mga nakakonektang app.",
    allowOff: "Naka-off ang mga nakakonektang app.",
    allowFailed: "Hindi ito nabago. Subukang muli.",
    farmEmpty: "Wala pang nagkonekta ng app sa bukid na ito.",
  },
  errors: {
    "Auth.OwnerCannotTurnOffTwoFactor": "Kailangang may naka-on na pangalawang factor ang bawat Owner, kaya hindi mo ito puwedeng i-off.",
    "Auth.LastFactor": "Kailangang may naka-on na pangalawang factor ang bawat Owner, kaya hindi mo puwedeng alisin ang huli mong passkey.",
    "Identity.StepUpRequired": "Hindi na valid ang iyong kumpirmasyon. Kumpirmahin ulit na ikaw ito.",
    "Auth.Forbidden": "Wala kang pahintulot na gawin ito.",
    "Users.CannotResetOwnTwoFactor": "Hindi mo puwedeng i-reset ang sarili mong two-factor authentication. Humingi ng tulong sa ibang Owner.",
    // #1284 — the passkey routes' refusals (record 1282 "What a caller sees").
    "Passkeys.Off": "Naka-off ang mga passkey sa web address na ito.",
    "Passkeys.NotFound": "Hindi nakita ang passkey na ito. I-reload ang page.",
    "Auth.PasskeyRefused": "Hindi tinanggap ang passkey. Subukan ulit.",
    "Auth.PasskeyLimitReached": "Naabot mo na ang pinakamaraming passkey na puwede. Mag-alis muna ng isa bago magdagdag ng iba.",
    "Users.CannotRemoveOwnPasskeys": "Hindi mo puwedeng alisin dito ang sarili mong mga passkey. Alisin ang mga ito sa Account / Seguridad.",
    // #1284 — every 401 with this title reads it: a request with a step-up
    // grant, which the API layer never resends (refresh.ts isUnresendable),
    // and any request whose session really ended, before the sign-in screen.
    "Auth.CredentialsSuperseded": "Nagbago ang iyong sign-in, kaya hindi ito nagawa. Subukan ulit, o mag-sign in ulit kung hihilingin sa iyo.",
    "Me.Language.Format": "Dapat 2–8 letrang code ang wika, halimbawa 'en'.",
    "EggLot.AssignedFlocksInsufficientStock":
      "Wala pang sapat na stock ang mga kawan na nakatalaga sa iyo para sa "
      + "bentang ito. Maaaring paganahin ng isang Owner ang pagbenta "
      + "mula sa ibang kawan sa Mga setting ng bukid.",
    // #721
    "SalesOrder.DiscountReasonRequired":
      "May linya na sa order na ito na mas mababa na ngayon sa presyo sa listahan. I-reload "
      + "ang order at kumpirmahin muli — kailangan nito ng dahilan ng diskwento.",
    "SalesOrder.DiscountReasonNotApplicable":
      "Wala nang linya sa order na ito na mas mababa sa presyo sa listahan, kaya hindi ito "
      + "tumatanggap ng dahilan ng diskwento. I-reload ang order at kumpirmahin muli.",
    // #727
    "SalesOrder.DiscountCeilingExceeded":
      "May linya sa order na ito na mas malaki ang diskwento kaysa sa pinapayagan ng "
      + "bukid na ito. Maaaring kumpirmahin ito ng isang Owner o Manager. Owner lang ang "
      + "maaaring magbago ng Pinakamataas na diskwento sa Mga setting ng bukid.",
    "SalesOrder.DiscountNotMeasurable":
      "May linya sa order na ito na hindi masusukat ang diskwento laban sa "
      + "pinakamataas. Kailangan itong kumpirmahin ng isang Owner o Manager.",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for the shared nav chrome (previously English-only under
  // the now-dropped English-first policy). Keys mirror en.ts nav exactly.
  // Several short abstract nouns kept as English loanwords (Overview,
  // Insights, Setup, Dashboard, Stock, History, Audit, Export, Account) —
  // same treatment as sales.reference/settings.timezoneLabel above, no
  // settled short Filipino equivalent in common PH tech UI use; flag for
  // native review.
  nav: {
    // Section headings (NavGroup.labelKey).
    groupOverview: "Overview",
    groupProduction: "Produksyon",
    groupSalesStock: "Benta at Stock",
    groupInsights: "Insights",
    groupSetup: "Setup",
    groupYou: "Ikaw",
    groupHelp: "Tulong",

    // Destination labels (NavEntry.labelKey).
    dashboard: "Dashboard",
    dailyEntry: "Araw-araw na Tala",
    flocks: "Mga Kawan",
    feed: "Pakain",
    water: "Tubig",
    inventory: "Imbentaryo",
    stock: "Stock",
    customers: "Mga Customer",
    sales: "Benta",
    history: "History",
    reports: "Mga Report",
    expenses: "Mga Gastos",
    farmSettings: "Mga setting ng bukid",
    grades: "Mga Grado",
    products: "Mga Produkto",
    users: "Mga User",
    connectedApps: "Mga nakakonektang app",
    audit: "Audit",
    export: "Export",
    account: "Account",
    // Distinct key from groupHelp above, same coincidental-equal-text
    // treatment as en.ts's own comment describes.
    help: "Tulong",

    // AppLayout chrome.
    skipToContent: "Lumaktaw papunta sa pangunahing content",
    primaryNavAriaLabel: "Pangunahin",
    signOut: "Mag-sign out",
    // machine-drafted (#182) — pending native review. #936: More-menu
    // recovery action for a deferred update prompt.
    updateAvailableAction: "May bagong bersyon",
    versionLabel: "v{{version}}",
    farmLoadFailedNeverLoaded:
      "Hindi na-load ang mga setting ng bukid na ito, kaya susundin ng mga "
      + "petsa ang device na ito sa halip na ang bukid.",
    farmLoadFailedStale:
      "Hindi ma-refresh ang mga setting ng bukid na ito, kaya posibleng "
      + "luma na ang nakikita mo rito.",
    tryAgain: "Subukan Ulit",
    titleSuffix: " — Cluckwork",

    // BottomNav chrome.
    tabBarAriaLabel: "Mga Seksyon",
    moreButton: "Higit Pa",
    menuTitle: "Menu",
    allSectionsAriaLabel: "Lahat ng seksyon",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for NumberField's stepper buttons. {{label}} is the
  // caller-supplied field name, interpolated not translated.
  numberField: {
    increaseLabel: "Dagdagan ang {{label}}",
    decreaseLabel: "Bawasan ang {{label}}",
    increaseByLabel: "Dagdagan ang {{label}} ng {{step}}",
    decreaseByLabel: "Bawasan ang {{label}} ng {{step}}",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for the app/screen error-boundary fallback UI.
  errorBoundary: {
    title: "May Nangyaring Mali",
    screenBody:
      "Nagkaproblema ang screen na ito at hindi natapos mag-load. Ligtas "
      + "ang anumang na-save mo na, pero maaaring kailanganin mong i-type "
      + "ulit ang kahit anong tina-type mo pa dito. Gumagana pa rin ang "
      + "ibang bahagi ng app.",
    appBody:
      "Nagkaproblema ang app at hindi natapos mag-load. Kadalasang "
      + "naaayos ito ng pag-reload.",
    reload: "I-reload",
    backToDashboard: "Bumalik sa dashboard",
    detailsSummary: "Mga detalye ng error",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for the light/night mode toggle. "Light"/"Night" (mode
  // names) kept as English loanwords — flag for native review.
  themeToggle: {
    switchToLightMode: "Lumipat sa light mode",
    switchToNightMode: "Lumipat sa night mode",
    light: "Light",
    night: "Night",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for the shared useConfirm dialog's reason field.
  // "Dahilan" matches the existing sales.voidReasonLabel precedent.
  useConfirm: {
    reasonLabel: "Dahilan *",
    reasonRequired: "Kailangan ng dahilan.",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling tl for the service-worker "update ready" banner
  // (UpdatePrompt.tsx, src/pwa).
  pwa: {
    updateAvailable: "May bagong bersyon ng Cluckwork na handa na.",
    versionChange: "v{{current}} → v{{available}}",
    reload: "I-reload",
    reloading: "Nire-reload…",
    later: "Mamaya",
  },
  namedEntityPicker: {
    loadMore: "Mag-load ng higit pa",
    loading: "Naglo-load…",
    noResults: "Walang natagpuang tugma",
    clear: "Burahin",
    // #512 US3 — pag-recover at mga announcement ng estado (picker-ui.md).
    retry: "Subukan ulit",
    unavailable: "Hindi available",
    unavailableExplanation: "Hindi na available ang record na ito.",
    searchFailed: "Hindi nakamag-search",
    loadMoreFailed: "Hindi nakama-load ng higit pa",
    results: "{{count}} resulta",
    // #826 — mga label na sarili ng MUI Autocomplete (tingnan ang en.ts).
    close: "Isara",
    open: "Buksan",
  },
  splash: {
    continue: "Magpatuloy",
    bannerAlt: "Banner ng {{farmName}}",
  },

  sales: {
    draftOrderHeading: "Draft na order",
    orderHeading: "Order",
    intro: "Gumawa ng mga order, maglaan ng stock, bayaran ang mga balanse, at panatilihin ang talaan ng benta.",
    orderContext: "Konteksto ng order",
    listValue: "Halaga sa listahan",
    listValueIncomplete: "Hindi available ang buong halaga sa listahan: may linyang walang maihahambing na presyong nasa listahan.",
    draftActions: "Mga aksiyon sa draft",

    manifestHeading: "Mga produkto sa order",
    settlementHeading: "Pagbabayad",
    stockCommitment: "Mga itlog para sa order",

    // Headings
    title: "Benta",
    loading: "Naglo-load…",
    payments: "Mga Bayad",
    ordersHeading: "Mga Order",

    // Buttons
    newOrder: "Bagong order",
    newDraftOrder: "Bagong draft na order",
    save: "i-save",
    cancelEdit: "kanselahin",
    reloadLine: "i-load muli ang linya",
    editConflict: "Nagbago ang linyang ito mula nang simulan mo ang pag-edit. Nananatili ang iyong mga inilagay. I-load muli ang linya upang gamitin ang pinakabagong halaga bago i-save.",
    edit: "i-edit",
    remove: "alisin",
    addLine: "Magdagdag ng linya",
    confirmOrderButton: "Kumpirmahin ang order (maglalaan ng stock)",
    cancelDraft: "Kanselahin ang draft",
    // Intentional screen-specific lowercase variant, distinct from
    // common.close ("Isara") — mirrors en.sales.close (#182).
    close: "isara",
    voidPaymentButton: "i-void",
    recordPayment: "Itala ang bayad",
    voidOrderButton: "I-void ang order (ibabalik ang stock)",
    open: "buksan",
    loadMore: "mag-load pa",

    // Form labels
    customer: "Kustomer",
    date: "Petsa",
    product: "Produkto",
    perLabel: "Bawat",
    quantity: "Dami",
    // #445
    quantityWithUnit: "Dami ({{unit}})",
    // The _one strings equal the base ON PURPOSE: Tagalog's CLDR "one"
    // category is broad (1, 2, 3, 5, 12, 30, …), not "exactly one", and
    // Tagalog nouns don't inflect for number anyway — the keys exist only to
    // satisfy catalog parity with en's genuinely singular forms.
    equalsEggs: "= {{count}} na itlog",
    equalsEggs_one: "= {{count}} na itlog",
    productOptionWithUnit: "{{name}} ({{count}} na itlog/{{unit}})",
    productOptionWithUnit_one: "{{name}} ({{count}} na itlog/{{unit}})",
    unitPriceWithCurrency: "Presyo bawat yunit ({{code}})",
    method: "Paraan",
    referenceOptional: "Reference (opsyonal)",
    noteOptional: "Tala (opsyonal)",
    amountWithCurrency: "Halaga ({{code}})",
    status: "Katayuan",

    // Table headers (shared across the items / payments / orders tables)
    qty: "Dami",
    eggs: "Itlog",
    listPrice: "Presyo sa listahan",
    unitPrice: "Presyo bawat yunit",
    discount: "Diskwento",
    aboveList: "Higit sa presyo sa listahan",
    atListShort: "Sa presyong nasa listahan",
    belowListBadge: "Mas mababa sa lista",
    // #727
    overMaximumBadge: "Higit sa pinakamataas",
    discountTotal: "Diskwento: −{{amount}} · {{percent}}% ng presyo sa listahan",
    discountTotalNoPct: "Diskwento: −{{amount}} mula sa presyo sa listahan",
    discountPartialNote: "may bahagi ng order na walang presyo sa listahan",
    discountPartialOnly: "Walang diskwento sa mga linyang masusukat — may bahagi ng order na walang presyo sa listahan.",
    discountUnknownOrder: "Walang presyo sa listahan ang alinmang linya — hindi matukoy ang diskwento ng order na ito.",
    // #773
    discountUnrecordedOrder: "Walang linyang may naitalang presyo sa listahan — mas maaga ang order na ito kaysa sa pagtatala ng presyo sa listahan, kaya hindi matukoy ang diskwento nito.",
    discountPartlyUnrecordedOrder: "May mga linyang walang naitalang presyo sa listahan at ang iba nama'y walang maihahambing — kaya hindi matukoy ang diskwento ng order na ito.",
    discountBadge: "{{percent}}% · {{amount}}",
    discountBadgeNoPct: "{{amount}} mula sa presyo sa listahan",
    // #721
    discountReasonHeadline: "Ang order na ito ay {{amount}} mas mababa sa presyo sa listahan, {{percent}}% ng order, sa {{below}} sa {{total}} linya.",
    discountReasonHeadlineNoPct: "Ang order na ito ay {{amount}} mas mababa sa presyo sa listahan, sa {{below}} sa {{total}} linya.",
    discountReasonLine: "{{percent}}% · {{amount}}",
    discountReasonLineNoPct: "{{amount}} mula sa presyo sa listahan",
    discountReasonLabel: "Dahilan ng diskwento *",
    discountReasonRequired: "Pumili ng dahilan ng diskwento.",
    discountReasonNoteLabel: "Tala (kailangan para sa Iba pa)",
    discountReasonNoteRequired: "Ilarawan ang dahilan.",
    discountReasonSummary: "Dahilan ng diskwento: {{reason}}",
    discountReasonSummaryWithNote: "Dahilan ng diskwento: {{reason}} ({{note}})",
    listPriceHintBelow: "{{amount}} mas mababa sa presyo sa listahan ({{percent}}%)",
    listPriceHintAbove: "{{amount}} higit sa presyo sa listahan ({{percent}}%)",
    listPriceHintAboveNoPct: "{{amount}} higit sa presyo sa listahan",
    listPriceHintBelowNoPct: "{{amount}} mas mababa sa presyo sa listahan",
    lineTotal: "Kabuuan ng linya",
    reference: "Reference",
    amount: "Halaga",
    total: "Kabuuan",
    // #769 — tingnan ang en.ts. "Nakabinbin" ang salitang ginagamit na ng
    // paymentsSummary, ng voidPaymentBody at ng ulat para sa parehong konsepto,
    // kaya iyon din ang ginagamit ng kolum, ng tulong at ng glosaryo (#688).
    outstanding: "Nakabinbin",
    settledBadge: "Bayad na",
    partlyPaidNote: "may bahagi nang nabayaran sa order na ito",

    // aria-labels
    editQuantityAriaLabel: "I-edit ang dami",
    editUnitPriceAriaLabel: "I-edit ang presyo bawat yunit",

    // Status-filter options — status labels now come from enums:status (#182).
    allOption: "Lahat",
    // #769 — sariling kontrol, hindi halaga sa dropdown ng status.
    unpaidOnlyFilter: "May nakabinbin lang",

    // Unit picker (the sale unit, e.g. "3 Dozen") — text equals the enum value.
    // NOTE (flag for native review): several unit/method nouns kept as common
    // English loanwords (Flat, Tray, Case, Carton, Bank Transfer, Mobile
    // Payment) — normal register in PH farm/retail software; confirm which
    // ones, if any, should switch to a Filipino term.
    unitEgg: "Itlog",
    unitDozen: "Dosena",
    unitFlat: "Flat",
    unitTray: "Tray",
    unitCarton: "Karton",
    unitCase: "Case",

    // Payment-method picker — text equals the enum value.
    methodCash: "Cash",
    methodCheck: "Tseke",
    methodCard: "Card",
    methodBankTransfer: "Bank Transfer",
    methodMobilePayment: "Mobile Payment",
    methodOther: "Iba pa",

    // Misc UI text
    addCustomerFirst: "Magdagdag muna ng customer (Customers page), pagkatapos gumawa ng order.",
    // #512 (T039)
    pickCustomerOption: "— pumili ng customer —",
    rowCustomerUnavailable: "Hindi na available ang customer na ito.",
    filterCustomerUnavailable: "Hindi na available ang customer na ito.",
    // #612
    farmWideAllocationNotice:
      "Pinapayagan ng setting na ito ng bukid na kumuha ng stock ang iyong "
      + "mga kumpirmasyon ng benta mula sa labas ng mga kawan na nakatalaga "
      + "sa iyo.",
    // #727
    discountCeilingNotice:
      "Nililimitahan ka ng bukid na ito sa {{percent}}% na diskwento mula sa presyo sa "
      + "listahan kada linya. Maaaring kumpirmahin ng isang Owner o Manager ang order "
      + "na lalampas dito.",
    discountCeilingWarning: "Mukhang may linya sa order na ito na mas malaki sa {{percent}}% ang "
      + "diskwento. Kapag kumumpirma, susuriin muli ang kasalukuyang limitasyon: kung lampas ito, "
      + "Owner o Manager lang ang makakakumpirma.",
    noOrdersMatch: "Walang tugmang order.",
    noOrdersMessage: "Wala pang order.",
    voidingNeedsAdmin: "Kailangan ng admin para mag-void.",
    voidReasonLabel: "Dahilan ng pag-void: {{reason}}",
    orderTotal: "Kabuuan: {{amount}}",
    perUnit: "bawat {{unit}}",
    eggsCount: "({{count}} na itlog)",
    // Interleaves JSX (<strong> around "outstanding …") — rendered via <Trans>.
    paymentsSummary: "Nabayaran {{paid}} — <strong>nakabinbin {{outstanding}}</strong>",

    // Inline validation messages
    enterValidAmount: "Maglagay ng valid na halaga.",
    noDecimalPlaces: "Walang decimal ang currency na ito.",
    atMostDecimals: "Pinakamarami {{count}} decimal para sa currency na ito.",
    enterAmountGreaterThanZero: "Maglagay ng halagang higit sa zero.",
    invalidUnitPrice: "Di-wastong presyo bawat yunit.",
    // machine-drafted (#182) — pending native review.
    quantityMustBeWholeNumber: "Dapat buong bilang ang dami.",
    loadSalesDataFailed: "Hindi na-load ang datos ng benta. Gumagana ba ang API?",
    loadOrdersFailed: "Hindi na-load ang mga order.",
    loadPaymentsFailed: "Hindi na-load ang mga bayad ng order na ito.",

    // Confirm / askReason dialogs (title / body / confirmLabel)
    confirmOrderTitle: "Kumpirmahin ang order na ito?",
    confirmOrderBody:
      "Ang stock ay inilalaan mula sa imbentaryo, ang pinakamatandang lote muna (FIFO). " +
      "Ang isang maling kumpirmasyon ay puwedeng i-undo gamit ang Void, na nagbabalik ng stock.",
    confirmOrderConfirmLabel: "Kumpirmahin ang order",
    cancelDraftTitle: "Kanselahin ang draft na ito?",
    cancelDraftBody: "Magiging kinansela ang order at hindi na ito puwedeng i-edit o kumpirmahin.",
    voidPaymentTitle: "I-void ang bayad na ito?",
    voidPaymentBody: "Tataas muli ang nakabinbin na halaga ng order ayon sa halaga ng bayad.",
    voidPaymentConfirmLabel: "I-void ang bayad",
    voidOrderTitle: "I-void ang nakumpirmang order na ito?",
    voidOrderBody: "Ang inilaang stock ay babalik sa eksaktong lote ng itlog na pinagmulan nito.",
    voidOrderConfirmLabel: "I-void ang order",

    // Templated success messages
    orderConfirmed: "Nakumpirma ang order {{ref}} — nailaan ang stock (FIFO).",
    draftOrderCancelled: "Nakansela ang draft na order.",
    paymentRecorded: "Naitala ang bayad.",
    paymentVoided: "Na-void ang bayad — tumaas muli ang nakabinbin na halaga.",
    orderVoided: "Na-void ang order {{ref}} — naibalik ang stock sa imbentaryo.",
    // #987 — ang listahan sa telepono.
    ordersCaption: "Pinakabago muna",
    allStatusesChip: "Lahat ng katayuan",
    allCustomersChip: "Lahat ng kustomer",
    filtersTitle: "Mga filter",
    filtersDoneButton: "Tapos",
    discountShort: "{{percent}}% bawas",
    dueShort: "{{amount}} nakabinbin",
    linesHeader: "Mga linya",
    noteHeader: "Tala",
    voidReasonHeader: "Dahilan ng pag-void",
    orderDetailsDialogTitle: "{{reference}} · {{customer}}",
    paymentDetailsDialogTitle: "{{date}} · {{method}}",
    paymentRecordedStatus: "Naitala",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling tl for the Daily entry capture screen (Task 11, en.ts, batch
  // B2). Keys mirror en.ts dailyEntry exactly, including the
  // {{status}}/{{n}}/{{count}}/{{grade}}/{{losses}}/{{total}}/{{cracked}}/
  // {{dirty}}/{{discarded}} placeholders (no <Trans> tags in this namespace).
  // The entry-locked banner's status word goes through the `enums`
  // statusLabel helper, not a key here.
  dailyEntry: {
    title: "Bilangin at i-grade ang mga itlog ngayong araw",

    // Imperative messages
    loadFlocksGradesFailed: "Hindi na-load ang mga kawan/grado. Gumagana ba ang API?",
    deepLinkUnavailable:
      "Ang link na ito para sa pag-edit ay tumuturo sa isang kawan o petsa "
      + "na hindi na available — ginagamit na lang ang mga karaniwang default.",

    // "Editing draft" badge
    editingDraftBadge: "Ina-edit ang draft",

    // Flock + date context row
    flockLabel: "Kawan",
    noFlocksYetOption: "— wala pang kawan —",
    // #512 — pisked trigger ng FlockPicker bago ang default value.
    selectFlockOption: "Pumili ng kawan",
    depletedFlockSuffix: " — naubos, para sa pagtatala ng lumang petsa lang",
    dateLabel: "Petsa",
    newFlockButton: "+ bagong kawan",

    // New-flock dialog
    newFlockDialogTitle: "Bagong kawan",
    nameLabel: "Pangalan",
    breedLabel: "Lahi",
    placedLabel: "Paglagay",
    birdsLabel: "Mga Ibon",
    createFlockButton: "Gumawa ng kawan",

    // Locked-day / prefill-failure banners
    entryLockedBanner:
      "Ang araw na ito ay {{status}} na — umiiral na ang mga lote ng itlog "
      + "nito. Ginagawa ang mga pagtatama mula sa History (mga admin: "
      + "i-adjust o i-void).",
    prefillFailedBanner:
      "Hindi na-check kung may tala na ang araw na ito — naka-block ang "
      + "pag-save para hindi ma-overwrite ang umiiral nang datos.",

    // Step headings
    stepLabel: "Hakbang {{n}}",
    stepOfTotal: "ng 2:",
    eggCountsHeading: "Bilang ng Itlog",
    gradingHeading: "Pag-grade",
    gradedCountCaption: "Binilang {{graded}}",
    collectionHeading: "1 · Bilangin ang nakolekta",
    collectionCaption: "Nakolekta at ibinukod na bilang",
    gradingWorkbenchHeading: "2 · I-grade ang mga itlog na nabebenta",
    gradingTargetCaption: "Target {{target}}",

    attentionHeading_one: "{{count}} bagay.",
    attentionHeading_other: "{{count}} bagay.",
    attentionDraftItem: "Hindi pa naisumite ang draft",
    attentionMortalityItem: "May {{count}} namatay na naitala, bababa ang bilang ng kawan sa {{flockCountAfter}} kapag isinumite",
    gradeRowLabel: "Hanay ng {{grade}}",

    // Count field labels
    totalEggsLabel: "Kabuuang Itlog",
    crackedLabel: "Basag",
    dirtyLabel: "Madumi",
    discardedLabel: "Itinapon",
    mortalityLabel: "Pagkamatay",
    totalEggsCaption: "Lahat ng itlog na nakolekta ngayon",
    mortalityEventCaption: "Pangyayari sa kawan · ibon",

    // Reconciliation readouts (counts pane)
    countsExceedTotalMessage:
      "Ang basag + madumi + itinapon ({{losses}}) ay lumagpas sa kabuuang "
      + "itlog ({{total}}).",
    sellableLabel: "Nabebenta",
    sellableFormula: "{{total}} − {{cracked}} − {{dirty}} − {{discarded}}",
    collectionTotalsLabel: "Kabuuan ng nakolekta",
    gradingTotalsLabel: "Kabuuan ng pag-grade",
    setAsideLabel: "Ibinukod",
    sellableTargetLabel: "Target na nabebenta",
    gradedLabel: "Na-grade",
    stillToGradeLabel: "Iga-grade pa",
    gradingProgress: "{{graded}} sa {{target}}",
    deactivatedGradeSuffix: " (naka-deactivate)",

    // Remainder-assignment gesture (grading pane)
    takeRemainderAriaLabel: "Ilagay lahat ng {{count}} na natitira sa {{grade}}",
    takeRemainderButton: "+{{count}}",
    armAriaLabel: "Pumili ng grado para sa {{count}} na natitira",
    disarmAriaLabel: "Kanselahin ang pagpili ng grado",
    armButton: "ilagay lahat sa…",
    disarmButton: "pumili ng grado…",

    // The `grading` derived object's copy (chip + pinned footer)
    fixCountsFirst: "Ayusin muna ang mga bilang",
    fixCountsShort: "ayusin ang mga bilang",
    overSellableCount: "higit sa bilang na nabebenta",
    overShort: "sobra",
    gradedDayAddsUp: "na-grade — tumutugma ang araw",
    allGradedShort: "lahat na-grade",
    leftToGrade: "natitirang i-grade",
    leftShort: "natitira",

    // Pinned footer (phone-only summary + saves)
    countsExceedFooterMessage: "Lumagpas sa kabuuan ang mga nawala — ayusin ang mga bilang",
    // #446 — ang _one ay katumbas ng base nang sadya (malawak ang CLDR "one"
    // ng Tagalog at hindi nagbabago ang anyo ng pangngalan).
    daySupportFeed: "Pakain: {{count}} na tala (tantiya: {{cost}})",
    daySupportFeed_one: "Pakain: {{count}} na tala (tantiya: {{cost}})",
    // Cost dropped when the day's rows span currencies — never a blended sum.
    daySupportFeedNoCost: "Pakain: {{count}} na tala",
    daySupportFeedNoCost_one: "Pakain: {{count}} na tala",
    daySupportFeedNone: "Pakain: 0 tala",
    daySupportWater: "Tubig: {{count}} na tala",
    daySupportWater_one: "Tubig: {{count}} na tala",
    daySupportWaterNone: "Tubig: 0 tala",
    stepperUnitCaption: "Nagbibilang bawat {{unit}} — bawat tap ng − / + ay gumagalaw ng {{count}} itlog. Ang pag-type ay naglalagay pa rin ng eksaktong numero.",
    sellableWord: "nabebenta",
    saveDraftButton: "I-save ang draft",
    submitButton: "Isumite ang araw",

    // Submit confirmation dialog (one-way action, #59)
    confirmSubmitTitle: "Isumite ang araw na ito?",
    confirmSubmitBody:
      "Gagawa ng mga lote ng itlog at hindi na maiedit ang tala. Ang mga "
      + "pagtatama pagkatapos nito ay kailangan ng adjustment ng manager.",
    confirmSubmitLabel: "Isumite ang araw",

    // Save-result messages
    submittedMessage: "Naisumite — {{count}} lote ng itlog ang nagawa.",
    draftSavedMessage: "Na-save ang draft.",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling tl for the Dashboard landing screen (Task 12, en.ts, batch
  // B2). Keys mirror en.ts dashboard exactly, including the {{count}}
  // placeholder (no <Trans> tags in this namespace). "Dashboard"/"Stock"/
  // "Available"/"Restricted"/"Customer" kept as English loanwords — same
  // treatment as nav.dashboard/nav.stock and sales.reference above; flag for
  // native review.
  dashboard: {
    morningHeading: "Magandang umaga. Kumusta ang bukid?",
    morningBrief: "Buod ngayong umaga",
    farmTime: "{{time}} oras sa bukid",
    allHousesRecorded: "May tala na ang bawat bahay ngayong araw.",
    collectionTitle: "Koleksyon ngayong umaga",
    collectedToday: "Nakolekta ngayong araw",
    availableStockTitle: "Magagamit na stock",
    recentOrdersTitle: "Mga kamakailang order",
    layRateTitle: "Dami ng itlog bawat inahin",
    flockScopeLabel: "Kawan",
    allFlocksOption: "Lahat ng kawan",
    chooseFlockTitle: "Pumili ng kawan",
    searchAccessibleFlocksLabel: "Maghanap ng accessible na kawan",
    flockListUnavailableMessage: "Hindi ma-load ang listahan ng kawan.",
    accessibleFlocksCount_one: "{{count}} accessible na kawan",
    accessibleFlocksCount_other: "{{count}} accessible na kawan",
    accessibleFlocksCountAtLeast: "{{count}}+ accessible na kawan",
    layRateContext: "{{scope}} · {{from}}–{{to}}",
    legendComplete: "Kumpleto",
    legendPartial: "Bahagya",
    legendNoEntry: "Walang tala",
    gradeColumn: "Grado",
    countColumn: "Bilang",
    shareColumn: "Bahagi",

    title: "Dashboard",

    // Imperative messages
    loadFailed: "Hindi na-load ang dashboard. Gumagana ba ang API?",
    panelLoadError: "Hindi na-load.",

    // Katayuan ng pagtatala (#654)
    todayPanelTitle: "Ngayon",
    // Tagalog nouns do not inflect for number, so both plural forms carry
    // the same text — same treatment as every other plural pair here.
    todayInCount_one: "{{in}} sa {{count}} bahay-manukan ang naitala",
    todayInCount_other: "{{in}} sa {{count}} bahay-manukan ang naitala",
    todayInCountAtLeast: "{{in}} sa hindi bababa sa {{count}} bahay-manukan ang naitala",
    noFlocksMessage: "Wala pang kawan — gumawa ng isa sa page na Araw-araw na Tala.",
    noEntryBadge: "Walang tala",
    todaySoFarLabel: "Ngayon, hanggang ngayon",
    yesterdayByClose: "Kahapon sa pagsara: {{total}}",
    recordAction: "Itala",
    recordHouseAction: "Itala ang {{flock}}",
    continueHouseAction: "Ituloy ang {{flock}}",
    entryStateRecordedTime: "Naitala {{time}}",
    entryStateDraftTime: "Draft, na-save {{time}}",
    attentionHouseNotRecorded: "Hindi pa naitala ang {{flock}}",
    attentionGradeBelowFloor:
      "Ang stock ng {{grade}} ay {{short}} na mas mababa sa pinakamababang stock",
    attentionGradesBelowFloor: "{{grades}} grado ang mas mababa sa pinakamababang stock",
    attentionMore_one: "+{{count}} pa",
    attentionMore_other: "+{{count}} pa",
    tileLinkLabel: "{{flock}}: buksan ang tala ngayong araw",
    tileLinkLabelMissing: "{{flock}}: wala pang tala, buksan ang tala ngayong araw",
    recordTodayHint: "Itala ngayon",
    pagerHouses: "Bahay-manukan {{first}} hanggang {{last}} sa {{total}}",
    pagerHousesAtLeast: "Bahay-manukan {{first}} hanggang {{last}} sa hindi bababa sa {{total}}",
    housesIncompleteNotice: "Ipinapakita ang unang {{total}} bahay-manukan. Maaaring may higit pa.",
    entriesIncompleteNotice: "Hindi nabasa ang lahat ng tala, kaya bahagi lang ng bukid ang saklaw ng katayuan at kabuuan ngayon.",
    entriesIncompleteBrief: "May tala ngayong araw ang lahat ng bahay-manukang nabasa, ngunit hindi nabasa ang lahat ng tala.",
    pagerOrders: "Order {{first}} hanggang {{last}} sa {{total}}",
    pagerOrdersOpen: "Order {{first}} hanggang {{last}}",
    pagerPrevious: "Naunang page ng {{panel}}",
    pagerNext: "Susunod na page ng {{panel}}",
    pagerNextFailed: "Hindi na-load ang susunod na page.",
    pagerRetryNext: "Subukan muli ang susunod na page ng {{panel}}",

    // Dami ng itlog bawat inahin (#654)
    trendPanelTitle: "Tendensiya ng dami ng itlog bawat inahin",
    // "average", not "katamtaman": the figure beside the chart is labelled
    // Average in this locale, and #688 says a locale must not use two words for
    // one control. (`katamtaman` also reads as middling rather than a mean.)
    trendStripLabel: "Itlog bawat araw, {{range}}. Pinakamataas {{max}}, average {{avg}}. Lahat ng kawan ay may tala bawat araw.",
    trendStripLabelBlanks_one: "Itlog bawat araw, {{range}}. Pinakamataas {{max}}, average {{avg}} sa mga panahong may tala ang lahat ng kawan. {{blank}} panahon ang hindi kumpleto.",
    trendStripLabelBlanks_other: "Itlog bawat araw, {{range}}. Pinakamataas {{max}}, average {{avg}} sa mga panahong may tala ang lahat ng kawan. {{blank}} panahon ang hindi kumpleto.",
    trendStripLabelNone: "Itlog bawat araw, {{range}}. Walang araw sa panahong ito ang may tala.",
    trendStripLabelPartialScale: "Itlog bawat araw, {{range}}. Pinakamataas {{max}}, mga panahong hindi kumpleto lamang. Walang panahong may tala ang lahat ng kawan, kaya walang average.",
    trendStripLabelNoFlocks: "Itlog bawat araw, {{range}}. Walang kawan sa bukid sa panahong ito.",
    trendScaleTitle: "Itlog bawat araw · sukat ng kumpletong araw",
    // #916 — walang kumpletong araw sa panahong ito, kaya ang sukat ay ang
    // pinakamataas na BAHAGYANG bilang, may sariling label para hindi ito
    // mabasa bilang kabuuang ani.
    trendScaleTitlePartial: "Itlog bawat araw · mga araw na hindi kumpleto lamang",
    trendScaleTitleNone: "Itlog bawat araw · walang naitalang bilang",
    trendPeak: "Pinakamataas {{total}}",
    // The loanword, as this catalog already uses for Hen-day and Draft:
    // "Katamtaman" wrapped the caption onto a second line on a 331px panel.
    trendCompleteAvg: "Average ng kumpletong araw {{total}}",
    trendNoCompleteAvg: "Walang average ng kumpletong araw",
    trendDayTip_one: "{{date}} – {{total}} itlog",
    trendDayTip_other: "{{date}} – {{total}} itlog",
    trendDayTipPartial_one: "{{date}} – {{total}} itlog, {{recorded}} sa {{expected}} kawan",
    trendDayTipPartial_other: "{{date}} – {{total}} itlog, {{recorded}} sa {{expected}} kawan",
    trendDayTipNone: "{{date}} – walang tala",
    trendDayTipNoFlocks: "{{date}} – walang kawan",
    henDaySubLabel_one: "Hen-day, {{range}} laban sa naunang {{days}} araw",
    henDaySubLabel_other: "Hen-day, {{range}} laban sa naunang {{days}} araw",
    rangeSpan: "{{from}} – {{to}}",
    rangeLabel: "Saklaw",
    rangePresetOption_one: "Huling {{total}} araw",
    rangePresetOption_other: "Huling {{total}} araw",
    rangeCustomOption: "Sariling saklaw…",
    rangeFromLabel: "Mula",
    rangeToLabel: "Hanggang",
    rangeApply: "Ilapat",
    rangeErrorIncomplete: "Ilagay ang parehong petsa.",
    rangeErrorBeforeCalendar: "Dapat may puwang ang saklaw para sa kasintagal na panahon bago ito.",
    rangeErrorOrder: "Hindi dapat mas huli ang simulang petsa kaysa sa huling petsa.",
    rangeErrorFuture: "Dapat magtapos ang saklaw sa {{date}} o mas maaga.",
    rangeErrorTooLong_one: "Pumili ng saklaw na hanggang {{days}} araw lamang.",
    rangeErrorTooLong_other: "Pumili ng saklaw na hanggang {{days}} araw lamang.",
    // #941 — ang pinalaking tsart: buong saklaw bilang mapa, na may araw-araw
    // na bintanang naka-scroll sa ilalim.
    expandLabel: "Palakihin",
    expandAriaLabel: "Palakihin ang tsart ng dami ng itlog bawat inahin",
    expandClose: "Bumalik sa dashboard",
    expandEscapeHint: "Isinasara ng Escape",
    expandPrev: "Mas lumang mga araw",
    expandNext: "Mas bagong mga araw",
    expandMapLabel_one: "Buong saklaw · {{days}} araw",
    expandMapLabel_other: "Buong saklaw · {{days}} araw",
    expandShown_one: "{{from}} – {{to}} sa {{days}} araw",
    expandShown_other: "{{from}} – {{to}} sa {{days}} araw",
    expandAllShown_one: "Ipinapakita ang lahat ng {{days}} araw",
    expandAllShown_other: "Ipinapakita ang lahat ng {{days}} araw",
    henDayDeltaUp: "+{{delta}} pts",
    henDayDeltaDown: "−{{delta}} pts",

    // Stock (#654)
    stockPanelTitle: "Stock",
    noStockMessage: "Wala pang stock — magtala at magsumite ng araw-araw na tala.",
    // Tagalog does not inflect the noun for number here, so both forms are the
    // same sentence; both keys still exist because the catalogs must carry an
    // identical key set (catalogParity.test.ts).
    eggsAvailableLabel_one: "itlog ang available",
    eggsAvailableLabel_other: "itlog ang available",
    stockLedgerLabel: "Stock ayon sa grado",
    stockCaptionRestricted: "{{restricted}} restricted",
    stockBelowFloorRowLabel: "Ang {{grade}} ay mas mababa sa pinakamababang stock nito",
    stockCaptionBelowFloor:
      "Ang stock ng {{grade}} ay {{short}} na mas mababa sa pinakamababang stock na {{floor}}",
    stockCaptionBelowFloorMany:
      "{{grades}} grado ang mas mababa sa pinakamababang stock nila",

    // Mga kamakailang benta (nakatago para sa ReadOnly/Denied, #127)
    salesPanelTitle: "Mga Kamakailang Benta",
    noOrdersMessage: "Wala pang order.",
    rowCustomerUnavailable: "Hindi na available ang customer na ito.",
    salesRowConfirmAction: "Suriin para kumpirmahin",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling tl for the Water capture + correction screen (Task 13, en.ts,
  // batch B2). Keys mirror en.ts water exactly, including the {{unit}}
  // placeholder (no <Trans> tags in this namespace). Source/Unit picker
  // values go through the `enums` waterSourceLabel/waterUnitLabel helpers,
  // not a key here.
  // #446 — machine-drafted, pending native review (translate-now policy).
  feed: {
    contextLabel: "Konteksto ng pagpapakain",
    rationCheck: "Suriin ang pakain",
    onHand: "Kasalukuyang stock",
    issue: "Gagamitin",
    afterIssue: "Matitirang stock",

    title: "Pakain",
    logButton: "Itala ang pakain",
    logFormTitle: "Itala ang pakain",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Mga filter",
    allFlocksChip: "Lahat ng kawan",
    allDatesChip: "Lahat ng petsa",
    rangeChip: "{{from}} – {{to}}",
    loadFailed: "Hindi ma-load ang mga kawan at mga item ng pakain. Gumagana ba ang API?",
    loadRecordsFailed: "Hindi ma-load ang mga tala ng pakain.",
    intro:
      "Itala kung ano ang ipinakain sa bawat kawan. Ang stock ay kinukuha muna "
      + "mula sa pinakalumang mga binili at ang tantiyang gastos ay mula sa mga lot na iyon.",
    flockLabel: "Kawan",
    // #512 — pisked trigger ng FlockPicker bago ang default value.
    selectFlockOption: "Pumili ng kawan",
    depletedFlockSuffix: " — ubos na, backfill lamang",
    itemLabel: "Item",
    itemOption: "{{name}} ({{onHand}} {{unit}} na natitira)",
    dateLabel: "Petsa",
    quantityLabel: "Dami",
    quantityLabelWithUnit: "Dami ({{unit}})",
    noteLabel: "Tala",
    recordFeedButton: "Itala ang pakain",
    quantityMustBePositive: "Ang dami ay dapat positibong numero.",
    recordedMessage: "Naitala ang pakain.",
    correctionsHint:
      "Ang maling naitalang pagpapakain ay itinutuwid sa pamamagitan ng Inventory "
      + "adjustment sa apektadong lot — hindi kailanman ine-edit ang mga tala ng pakain.",
    filterFlockLabel: "Salain ayon sa kawan",
    // #512 T038 — hindi na maibasa ang id ng fila; nananatili ang EXACT na
    // filter (hindi papalitan) at ang retry ay naga-redo lang ng GET.
    filterFlockUnavailable:
      "Hindi na available ang kawan na nakarecord sa mga rekord na ito.",
    rowFlockUnavailable: "Hindi na available ang kawan na ito.",
    inactiveItemSuffix: " — hindi aktibo, inuubos ang natitirang stock",
    inactiveEmptyItemSuffix: " — hindi aktibo, wala nang stock",
    recordsHeading: "Paggamit ng pakain",
    recordsCaption: "Talaan ayon sa petsa",
    fromLabel: "Mula",
    toLabel: "Hanggang",
    noRecordsMatch: "Walang tumutugmang tala ng pakain.",
    noRecordsMessage: "Wala pang tala ng pakain.",
    dateHeader: "Petsa",
    flockHeader: "Kawan",
    itemHeader: "Item",
    amountHeader: "Dami",
    estimatedCostHeader: "Tantiyang gastos",
    noteHeader: "Tala",
    loadMoreButton: "mag-load pa",
  },
  water: {
    contextLabel: "Konteksto ng tubig",
    directMode: "Direktang dami",
    meterMode: "Mga pagbasa ng metro",
    entryMode: "Paraan ng pagtatala",
    readingCheck: "Suriin ang pagbasa",
    result: "Resulta",

    title: "Tubig",
    logButton: "Itala ang tubig",
    logFormTitle: "Itala ang tubig",
    correctFormTitle: "Itama ang tubig",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Mga filter",
    allFlocksChip: "Lahat ng kawan",
    allDatesChip: "Lahat ng petsa",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages
    loadFlocksFailed: "Hindi na-load ang mga kawan. Gumagana ba ang API?",
    loadRecordsFailed: "Hindi na-load ang mga tala ng tubig.",
    concurrentEditError:
      "Kababago lang ng record na ito sa ibang lugar — i-reload ang "
      + "listahan at subukan ulit.",

    intro:
      "Itala kung ano ang ininom ng bawat kawan — direktang dami, o mga "
      + "reading ng meter (ang dami ay ang delta ng meter). Puwedeng itama "
      + "ang mga tala pagkatapos; naka-fix ang kawan at petsa.",

    // Capture form labels
    flockLabel: "Kawan",
    selectFlockOption: "Pumili ng kawan",
    depletedFlockSuffix: " — naubos, para sa pagtatala ng lumang petsa lang",
    dateLabel: "Petsa",
    sourceLabel: "Pinagmulan",
    unitLabel: "Yunit",
    meterStartLabel: "Simula ng Meter",
    meterEndLabel: "Dulo ng Meter",
    quantityLabelWithUnit: "Dami ({{unit}})",
    noteLabel: "Tala",

    // Capture form buttons
    recordWaterButton: "Itala ang tubig",
    saveCorrectionButton: "I-save ang pagtatama",
    cancelEditButton: "kanselahin ang pag-edit",

    // Inline validation messages
    quantityMustBePositive: "Dapat positibong numero ang dami.",
    bothMeterReadingsRequired: "Kailangan ang parehong reading ng meter.",

    // Save-result messages
    recordedMessage: "Naitala ang tubig.",
    recordCorrectedMessage: "Naitama ang tala ng tubig.",

    // Records list — filters
    filterFlockLabel: "Salain ayon sa kawan",
    filterFlockUnavailable:
      "Ang kalahi na kawan sa mga tala na ito ay hindi na available.",
    rowFlockUnavailable: "Hindi na available ang kawan na ito.",
    recordsHeading: "Talaan ng tubig",
    recordsCaption: "Talaan ayon sa petsa",
    fromLabel: "Mula",
    toLabel: "Hanggang",
    noRecordsMatch: "Walang tumugmang tala ng tubig.",
    noRecordsMessage: "Wala pang tala ng tubig.",

    // Records table
    dateHeader: "Petsa",
    flockHeader: "Kawan",
    amountHeader: "Dami",
    sourceHeader: "Pinagmulan",
    metersHeader: "Meter",
    noteHeader: "Tala",
    correctButton: "itama",
    loadMoreButton: "mag-load pa",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling tl for the Egg grade catalog admin screen (Task 14, en.ts,
  // batch B2 — the last B2 screen). Keys mirror en.ts grades exactly (no
  // placeholders in this namespace). The Type picker/cell goes through the
  // `enums` gradeTypeLabel helper, and the Active/Inactive status pill
  // through `enums` statusLabel — neither is a key here. Grade NAMES (g.name)
  // are free-form farm data and stay raw, never routed through the catalog.
  // "Sort" kept as an English loanword (same treatment as sales.reference
  // above) — flag for native review.
  grades: {
    title: "Mga Grado ng Itlog",
    loadingTitle: "Mga Grado",
    entitySingular: "Grado",

    // Imperative message
    loadGradesFailed: "Hindi na-load ang mga grado. Gumagana ba ang API?",

    intro:
      "Lumalabas ang mga nabebentang grado sa mga picker ng daily entry at "
      + "order. Kapag na-deactivate ang isang grado, aalisin ito sa mga "
      + "picker; hindi maaapektuhan ang umiiral na stock at history. Ang "
      + "bawat grado ay maaaring magkaroon ng pinakamababang stock — ang "
      + "punto kung saan nagsisimulang magbabala ang Stock at ang Dashboard.",

    // Buttons
    newGradeButton: "Bagong grado",
    newGradeDialogTitle: "Bagong grado",
    editGradeDialogTitle: "I-edit ang grado",
    addGradeButton: "Magdagdag ng grado",
    editButton: "i-edit",
    deactivateButton: "i-deactivate",
    activateButton: "i-activate",

    // Create-dialog form labels
    nameLabel: "Pangalan *",
    typeLabel: "Uri",
    sortLabel: "Sort",
    saleableLabel: "nabebenta",
    editNameLabel: "Pangalan",

    // Table headers
    nameHeader: "Pangalan",
    typeHeader: "Uri",
    sortHeader: "Sort",
    saleableHeader: "Nabebenta",
    statusHeader: "Katayuan",

    // Saleable column's "yes" badge
    saleableYesBadge: "Oo",

    floorHeader: "Pinakamababang stock",
    floorLabel: "Pinakamababang stock (mga itlog)",
    floorNotSet: "Hindi nakatakda",
    floorHelp:
      "Magbabala sa Stock at sa Dashboard kapag bumaba sa bilang na ito ang "
      + "mga itlog na available. Iwanang blangko kung ayaw ng babala.",
    floorOwnerOnlyMessage:
      "Ang Owner lamang ang makakapagpalit ng pinakamababang stock ng isang grado.",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling tl for the Feed & inventory screen (Task 16, en.ts, batch
  // B3 — first of four B3 screens). Keys mirror en.ts inventory exactly,
  // including the {{name}}/{{quantity}}/{{unit}}/{{category}}/{{code}}
  // placeholders (no <Trans> tags in this namespace). Category and
  // movement-type displays go through the `enums`
  // inventoryCategoryLabel/inventoryMovementLabel helpers, not a key here —
  // the {{category}} placeholder in notFeedableMessage IS that
  // already-labelled value, per en.ts's own comment. "Lote" used throughout
  // for "lot" (a received inventory batch) — an established loanword
  // already used in dailyEntry's "lote ng itlog", distinct from "kawan"
  // (the word used for bird flocks).
  inventory: {
    movementPolicy: "Itinatala ang paggamit sa Pakain. Nananatiling maa-audit ang mga pagwawasto sa stock.",
    movementHeading: "Talaan ng galaw",
    chooseAnotherItem: "Pumili ng ibang item",
    title: "Feed at Imbentaryo",
    intro:
      "Tumanggap ng stock bilang pagbili; bawat pagbabago ay napupunta sa "
      + "talaan ng galaw ng item. Itala ang paggamit ng feed ng mga kawan sa pahina ng Pakain.",

    // Imperative messages
    loadInventoryFailed: "Hindi na-load ang imbentaryo. Gumagana ba ang API?",
    invalidCostError: "Di-wastong halaga.",
    itemCreatedMessage: "Nagawa ang item.",
    loadLedgerFailed: "Hindi na-load ang talaan ng galaw.",
    loadLotsFailed: "Hindi na-load ang mga lote ng item.",
    quantityMustBePositive: "Dapat positibong numero ang dami.",
    purchaseRecordedMessage: "Naitala ang pagbili — natanggap ang stock.",
    adjustQuantityRequired:
      "Dapat hindi zero ang dami ng pagsasaayos (negatibo ang nag-aalis ng "
      + "stock).",
    adjustReasonRequired: "Kailangan ng dahilan para sa mga pagtatama.",
    correctionRecordedMessage: "Naitala ang pagtatama sa talaan ng galaw.",

    // Page-head button + New/edit item dialogs
    newItemButton: "Bagong item",
    newItemDialogTitle: "Bagong item ng imbentaryo",
    editItemDialogTitle: "I-edit ang item",
    itemNameLabel: "Pangalan ng item *",
    editItemNameLabel: "Pangalan ng item",
    categoryLabel: "Kategorya",
    unitLabel: "Yunit *",
    editUnitLabel: "Yunit",
    defaultCostLabel: "Default na halaga/yunit",
    addItemButton: "Magdagdag ng item",

    // Item panel (opened item)
    itemPanelHeading: "{{name}} — {{quantity}} {{unit}} available",
    recordPurchaseButton: "Itala ang pagbili",
    recordUsageLink: "Itala ang paggamit sa pahina ng Pakain",
    correctStockButton: "Itama ang stock",
    notFeedableMessage:
      "Hindi ipinapakain sa mga kawan ang mga item na {{category}} — ang "
      + "paggamit ay para lang sa mga item na Feed, Suplemento, at Aditibo.",
    correctionsNeedAdminMessage: "Kailangan ng admin para sa mga pagtatama ng stock.",
    noLotsMessage: "Wala pang lote — ang mga pagtatama ay para sa isang natanggap na lote.",

    // Record-purchase dialog
    recordPurchaseDialogTitle: "Itala ang pagbili — {{name}}",
    receivedLabel: "Natanggap",
    quantityLabelWithUnit: "Dami ({{unit}})",
    unitCostLabel: "Halaga bawat yunit",
    unitCostWithCurrencyLabel: "Halaga bawat yunit ({{code}})",
    costPlaceholderItemDefault: "default ng item",
    costPlaceholderRequired: "kailangan",
    lotNumberLabel: "Numero ng Lote",
    expiryLabel: "Expiry",
    noteLabel: "Tala",
    recordPurchaseSubmitButton: "Itala ang pagbili",

    // Record-usage dialog
    flockLabel: "Kawan",
    depletedFlockSuffix: " (naubos — para sa pagtatala ng lumang petsa lang)",
    dateLabel: "Petsa",

    // Correct-stock dialog
    correctStockDialogTitle: "Itama ang stock — {{name}}",
    lotFieldLabel: "Lote",
    typeLabel: "Uri",
    adjustTypeAdjustmentOption: "Pagsasaayos (±)",
    adjustTypeDiscardOption: "Pagtapon (write-off)",
    adjustQuantityPlaceholderDiscard: "dami na itinapon",
    adjustQuantityPlaceholderCorrection: "± pagtatama",
    reasonLabel: "Dahilan *",
    recordCorrectionButton: "Itala ang pagtatama",

    // Movement ledger table
    noMovementsMessage: "Wala pang galaw — magtala ng pagbili sa itaas.",
    loadMoreButton: "mag-load pa",

    // Items table
    nameHeader: "Pangalan",
    categoryHeader: "Kategorya",
    onHandHeader: "Available",
    defaultCostHeader: "Default na halaga",
    statusHeader: "Katayuan",
    openButton: "buksan",
    editButton: "i-edit",
    deactivateButton: "i-deactivate",
    activateButton: "i-activate",
    // #987 — ang listahan sa telepono.
    itemsHeading: "Mga item",
    itemsCaption: "Ayon sa pangalan",
    unitHeader: "Yunit",
    lotsHeader: "Mga lote",
    lotsOpenValue: "{{lots}} bukas",
    costPerUnitShort: "{{cost}} / {{unit}}",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling tl for the Product catalog + packed-unit conversions screen
  // (Task 17, en.ts, batch B3 — second B3 screen). Keys mirror en.ts
  // products exactly, including the {{count}}/{{code}}/{{unitCode}}
  // placeholders (no <Trans> tags in this namespace). Active/Inactive
  // status on both tables goes through the `enums` statusLabel helper, not
  // a key here. Product/grade names and unitCode are free-form farm data
  // and stay raw. "Catalog" kept as an English loanword (same treatment as
  // sales.reference above) — flag for native review.
  products: {
    title: "Mga Produkto",
    entitySingular: "Produkto",
    packedUnitEntitySingular: "Nakapaketeng yunit",

    // Imperative messages
    loadCatalogFailed: "Hindi na-load ang catalog. Gumagana ba ang API?",
    enterPriceAsNumber: "Maglagay ng presyo bilang simpleng numero.",
    noDecimalPlaces: "Walang decimal ang currency na ito.",
    atMostDecimals: "Pinakamarami {{count}} decimal para sa currency na ito.",
    conflictRebindMessage:
      "Binago ng ibang tao ang produktong ito — ipinapakita na ngayon ng "
      + "form ang pinakabagong mga value; i-apply ulit ang iyong mga pagbabago.",
    packedUnitConflictRebindMessage:
      "Binago ng ibang tao ang nakapaketeng yunit na ito — ipinapakita na ngayon ng "
      + "form ang pinakabagong mga value; i-apply ulit ang iyong mga pagbabago.",

    intro:
      "Ang ibinebenta ng bukid. Bawat produktong itlog ay naka-map sa isang "
      + "grado ng itlog — kumukuha ang benta ng stock mula sa mga lote ng "
      + "grado na iyon. Kapag na-deactivate, aalisin ang produkto sa mga "
      + "picker; pinapanatili ng history ang pangalan nito.",

    // Page-head button + New/edit product dialogs
    newProductButton: "Bagong produkto",
    newProductDialogTitle: "Bagong produkto",
    editProductDialogTitle: "I-edit ang produkto",

    // Product form labels
    nameLabel: "Pangalan",
    gradeLabel: "Grado",
    pickGradeOption: "Pumili ng grado…",
    soldPerLabel: "Ibinebenta bawat",
    defaultPriceLabel: "Default na presyo",
    defaultPriceWithCurrencyLabel: "Default na presyo ({{code}})",
    priceOptionalPlaceholder: "opsyonal",
    notesLabel: "Mga Tala",
    addProductButton: "Magdagdag ng produkto",

    // Packed-unit (egg-unit-conversion) dialog
    eggsPerUnit: "Itlog kada {{unitCode}}",
    packedUnitDialogTitle: "Yunit ng pakete",
    eggsPerUnitFieldLabel: "Itlog kada yunit",
    activeCheckboxLabel: "aktibo",

    // Products table
    noProductsMessage: "Wala pang produkto.",
    nameHeader: "Pangalan",
    gradeHeader: "Grado",
    soldPerHeader: "Ibinebenta bawat",
    defaultPriceHeader: "Default na presyo",
    statusHeader: "Katayuan",
    editButton: "i-edit",
    deactivateButton: "i-deactivate",
    activateButton: "i-activate",

    // Packed units table
    packedUnitsHeading: "Mga Yunit ng Pakete",
    packedUnitsIntro:
      "Ilang itlog ang laman ng bawat yunit kapag nagbebenta (12, 18, o 30 "
      + "ang isang carton depende sa iyong market — i-set ang sa iyo). Ang "
      + "pagbabago ng yunit ay nakakaapekto lang sa mga susunod na benta; "
      + "pinapanatili ng mga naitalang order ang bilang na ipinagbili sa "
      + "kanila.",
    unitHeader: "Yunit",
    eggsPerUnitHeader: "Itlog kada yunit",
    alwaysOneMessage: "laging 1",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling tl for the Egg stock summary + drill-down screen (Task 18,
  // en.ts, batch B3 — third B3 screen). Keys mirror en.ts stock exactly,
  // including the {{available}}/{{grades}} placeholders (no <Trans> tags in
  // this namespace). The movement ledger's Type cell goes through the
  // `enums` stockMovementLabel helper, not a key here. Grade/lot names and
  // quantity values are free-form farm data and stay raw. "Restricted" and
  // "medication withdrawal" kept as English/Taglish loanwords — no settled
  // short Filipino equivalent in common PH farm-software use; flag for
  // native review.
  stock: {
    restrictionPolicy: "May stock na may restriksyon, ngunit hindi ito maaaring ilaan sa mga benta.",
    gradesLabel: "Mga grado",
    noRestrictions: "Walang restriksyon",

    floorBandTitle_one: "{{count}} grado ang mas mababa sa pinakamababang stock nito",
    floorBandTitle_other: "{{count}} grado ang mas mababa sa pinakamababang stock nila",
    floorBandItem: "Ang {{grade}} ay {{short}} na mas mababa sa stock na {{floor}}",
    belowFloorTag: "Mababa sa stock",
    belowFloorTagLabel:
      "Mas mababa sa pinakamababang stock: {{available}} ang available, "
      + "{{short}} ang kulang sa {{floor}} na itlog",
    shortfallLine: "{{short}} na mas mababa sa stock na {{floor}}",
    floorAbove: "Pinakamababang stock {{floor}} · {{over}} ang labis",
    floorNotSet: "Walang pinakamababang stock",
    floorPolicy:
      "Ang pinakamababang stock ay itinatakda bawat grado sa Mga Grado ng Itlog.",
    title: "Stock",

    // Imperative messages
    loadStockFailed: "Hindi na-load ang stock. Gumagana ba ang API?",
    loadLotsFailed: "Hindi na-load ang mga lote ng grado.",
    loadMovementsFailed: "Hindi na-load ang mga galaw ng lote.",

    noStockMessage: "Wala pang stock — magtala at magsumite ng araw-araw na tala.",

    // By-grade stock table
    availableHeader: "Available",
    restrictedHeader: "Restricted",
    lotsButton: "mga lote",
    hideLotsButton: "itago ang mga lote",
    totalAvailableMessage:
      "{{available}} itlog ang available sa {{grades}} grado. Restricted = "
      + "nasa ilalim ng medication withdrawal, hindi puwedeng ibenta.",

    // Lots drill-down (per grade)
    lotsHeading: "Mga Lote",
    noLotsMessage: "Wala pang lote para sa grado na ito.",
    noLotsMatch: "Walang tumutugmang lote — subukan ang ibang saklaw ng petsa.",
    producedOnHeader: "Petsa ng Produksyon",
    producedHeader: "Produksyon",
    historyButton: "history",
    hideHistoryButton: "itago ang history",
    // #465 — paging + saklaw ng petsa sa talahanayan ng mga lote.
    fromLabel: "Mula",
    toLabel: "Hanggang",
    loadMoreButton: "mag-load pa",

    // Movement ledger drill-down (per lot)
    movementLedgerHeading: "Talaan ng Galaw",
    movementLedgerIntro:
      "Bawat pagbabago sa available na itlog ng lote na ito — ang running "
      + "total ay palaging katumbas ng balanse sa itaas.",
    ledgerWhenHeader: "Kailan (UTC)",
    ledgerTypeHeader: "Uri",
    ledgerChangeHeader: "Pagbabago",
    ledgerReasonHeader: "Dahilan",

    // #406 — write-off / reconciliation kada lote (Owner/Manager lamang).
    writeOffButton: "i-write off",
    writeOffNeedsAdminMessage: "Ang mga pagwawasto ng stock ay nangangailangan ng Owner o Manager.",
    writeOffDialogTitle: "Iwasto ang stock — lote ng {{date}}",
    writeOffTypeLabel: "Uri",
    writeOffDirectionLabel: "Direksyon",
    writeOffDirectionRemoveOption: "Bawasan ang itlog (nawala o mas kaunti sa naitala)",
    writeOffDirectionAddOption: "Ibalik ang itlog (mas marami ang nabilang)",
    writeOffQuantityLabel: "Itlog",
    writeOffReasonLabel: "Dahilan",
    writeOffPreviewMessage: "{{current}} → {{result}} ang available",
    writeOffSubmitButton: "Itala ang pagwawasto",
    writeOffRecordedMessage: "Naitala ang pagwawasto — {{available}} na ang available.",
    writeOffQuantityRequired: "Ilagay kung ilang itlog.",
    writeOffReasonRequired: "Kailangan ng dahilan ang mga pagwawasto.",
    writeOffOutOfRangeMessage:
      "Ang resulta ay dapat manatili sa pagitan ng 0 at ng {{produced}} na ginawa ng loteng ito. "
      + "Ang bilang na lampas sa produksyon ay pagsasaayos ng araw-araw na entry.",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling tl for the Flock roster + bird ledger screen (Task 19,
  // en.ts, batch B3 — last B3 screen). Keys mirror en.ts flocks exactly,
  // including the {{name}}/{{count}}/{{weeks}} placeholders (no <Trans>
  // tags in this namespace). The bird-ledger Type picker/cell and the
  // flocks table's Status badge go through the `enums`
  // flockMovementLabel/statusLabel helpers, not a key here. Flock
  // name/breed are free-form farm data and stay raw. "deplete"/"archive"
  // translated as "ubusin"/"i-archive" — "ubusin" ties to the already-used
  // "naubos" (depleted) adjective elsewhere in the catalog; "i-archive"
  // matches the i-edit/i-deactivate loanword-verb pattern. Both flagged for
  // native review.
  flocks: {
    title: "Mga Kawan",
    entitySingular: "Kawan",

    // Imperative messages
    loadFlocksFailed: "Hindi na-load ang mga kawan. Gumagana ba ang API?",
    loadMovementsFailed: "Hindi na-load ang mga galaw.",
    conflictRebindMessage:
      "Binago ng ibang tao ang kawang ito — ipinapakita na ngayon ng "
      + "form ang pinakabagong mga value; i-apply ulit ang iyong mga pagbabago.",
    conflictRebindFailedMessage:
      "Binago ng ibang tao ang kawang ito at hindi na-load ang "
      + "pinakabagong halaga nito — isara ang form at subukan ulit.",

    newFlockButton: "Bagong kawan",
    intro:
      "I-deplete kapag wala nang ibon; i-archive para itago ang kawan sa "
      + "mga picker at sa dashboard. Patuloy na nire-resolve ng history ang "
      + "mga pangalan ng mga naka-archive na kawan.",

    // New-flock dialog
    newFlockDialogTitle: "Bagong kawan",
    nameLabel: "Pangalan *",
    breedLabel: "Lahi *",
    placedLabel: "Paglagay",
    birdsLabel: "Mga Ibon",
    addFlockButton: "Magdagdag ng kawan",

    // Edit-flock dialog
    editFlockDialogTitle: "I-edit ang kawan",
    editNameLabel: "I-edit ang pangalan",
    editBreedLabel: "I-edit ang lahi",
    editPlacedLabel: "I-edit ang petsa ng paglagay",
    editCountLabel: "I-edit ang bilang ng ibon",

    // Show-archived toggle
    showArchivedLabel: "ipakita ang {{count}} naka-archive",

    noFlocksMessage: "Wala pang kawan.",
    noFlocksMatch: "Walang tumutugmang kawan — lahat ng kawan ay naka-archive ngayon.",

    // Flocks table
    nameHeader: "Pangalan",
    breedHeader: "Lahi",
    placedHeader: "Paglagay",
    ageHeader: "Edad",
    birdsHeader: "Mga Ibon",
    statusHeader: "Katayuan",
    ageWeeksSuffix: "{{weeks}} ling",

    // Row actions
    editButton: "i-edit",
    depleteButton: "ubusin",
    archiveButton: "i-archive",
    reactivateButton: "i-reactivate",
    openLedgerButton: "mga ibon",
    closeLedgerButton: "isara",

    // Deplete/archive confirm dialogs
    depleteConfirmTitle: "Ubusin ang \"{{name}}\"?",
    depleteConfirmBody:
      "Hihinto ang kawan sa pagtanggap ng bagong entry. Gumagana pa rin ang "
      + "pagtatala ng lumang petsa (backfill).",
    depleteConfirmLabel: "Ubusin ang kawan",
    archiveConfirmTitle: "I-archive ang \"{{name}}\"?",
    archiveConfirmBody:
      "Mawawala ito sa mga picker at sa dashboard, at hindi na tatanggap ng bago.",
    archiveConfirmLabel: "I-archive ang kawan",

    // Bird ledger panel
    ledgerHeading: "Talaan ng ibon — {{name}}",
    ledgerIntro: "Ang mga row ng pagkamatay ay galing sa mga naisumiteng daily entry.",
    ledgerIntroAdminNote:
      " Itala ang pagtanggal dito; gumamit ng negatibong pagsasaayos para "
      + "itama ang maling bilang.",
    ledgerIntroWorkerNote: " Kailangan ng admin para magtala ng pagtanggal at pagsasaayos.",
    recordMovementButton: "Itala ang galaw",

    // Record-movement dialog
    recordMovementDialogTitle: "Itala ang galaw ng ibon",
    dateLabel: "Petsa",
    typeLabel: "Uri",
    noteLabel: "Tala",
    recordButton: "Itala",

    noMovementsMessage: "Wala pang galaw — nasa unang bilang pa rin ang kawan.",

    // Movement ledger table
    ledgerDateHeader: "Petsa",
    ledgerTypeHeader: "Uri",
    ledgerBirdsHeader: "Mga Ibon",
    ledgerNoteHeader: "Tala",
    loadMoreButton: "mag-load pa",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Settings screen. Keys mirror en.ts settings exactly, including the
  // {{cap}}/{{actualKb}}/{{limitKb}}/{{code}} placeholders and the <strong>
  // tag in logoSquareHint.
  // "Time zone" / "Locale" / "Currency" / "Localization" kept as English
  // loanwords (flag for native review) — no settled short Filipino term is in
  // common use in PH tech UIs for these; same treatment as sales.reference
  // above.
  settings: {
    eyebrow: "Konpigurasyon ng bukid",
    heading: "Mga setting ng bukid",
    intro:
      "Kung paano tinatawag ng bukid na ito ang sarili nito, at ang locale, "
      + "time zone, at currency na ginagamit nito sa pagtala at pagbasa ng trabaho.",
    loadFailedMessage: "Hindi na-load ang mga setting ng bukid.",

    identityImagesHeading: "Pagkakakilanlan at mga larawan",
    imageGuidanceHeading: "Gabay sa larawan",

    // Logo panel
    logoSectionHeading: "Logo",
    logoAlt: "Kasalukuyang logo ng bukid",
    logoLoadingMessage: "Naglo-load ang logo…",
    logoLoadFailedMessage: "Hindi na-load ang logo.",
    logoNoneMessage: "Walang naka-set na logo — ipinapakita ng sidebar ang Cluckwork mark.",
    uploadLogoButton: "Mag-upload ng logo",
    replaceLogoButton: "Palitan ang logo",
    removeLogoButton: "Alisin",
    logoRulesHint:
      "PNG, JPEG, o WebP, hanggang {{cap}} at 4096 px kada gilid. Hindi "
      + "tinatanggap ang mga animated na larawan. Na-save ang larawan nang "
      + "na-rewrite, tanggal ang camera at location metadata.",
    logoSquareHint:
      "Maliit lang lumalabas ang logo sa sidebar, halos kasingtaas ng isang "
      + "linya ng teksto. Maganda ang tingin doon ng simpleng marka at ng "
      + "malawak na wordmark. Ang hindi umuubra ay ang "
      + "<strong>detalyadong</strong> larawan — sa sukat na iyon ay lumiliit "
      + "ito hanggang hindi na mabasa, kaya ilagay iyon sa banner sa ibaba. "
      + "Mas maganda kung transparent ang background sa isang light na "
      + "disenyo.",
    logoWorkingMessage: "Pinoproseso…",
    logoUpdatedMessage: "Na-update ang logo.",
    logoRemovedMessage: "Naalis ang logo.",
    logoOversizeMessage: "{{actualKb}} KB ang larawang iyon. Ang limitasyon ay {{limitKb}} KB.",
    removeLogoConfirmTitle: "Alisin ang logo ng bukid?",
    removeLogoConfirmBody:
      "Babalik ang sidebar sa Cluckwork mark. Puwede kang mag-upload ulit "
      + "anumang oras.",
    removeLogoConfirmLabel: "Alisin ang logo",

    // Banner panel (#179)
    bannerSectionHeading: "Banner",
    bannerAlt: "Kasalukuyang banner ng bukid",
    bannerLoadingMessage: "Naglo-load ang banner…",
    bannerLoadFailedMessage: "Hindi na-load ang banner.",
    bannerNoneMessage: "Walang naka-set na banner — nilalaktawan ang splash pagkatapos mag-log in.",
    uploadBannerButton: "Mag-upload ng banner",
    replaceBannerButton: "Palitan ang banner",
    removeBannerButton: "Alisin",
    bannerRulesHint:
      "PNG, JPEG, o WebP, hanggang {{cap}} at 4096 px kada gilid. Ipinapakita "
      + "nang buong-laki sa isang splash pagkatapos mag-log in, isang beses "
      + "kada session — maganda rito ang malawak o detalyadong larawan, "
      + "hindi katulad ng maliit na logo sa sidebar.",
    bannerWorkingMessage: "Pinoproseso…",
    bannerUpdatedMessage: "Na-update ang banner.",
    bannerRemovedMessage: "Naalis ang banner.",
    bannerOversizeMessage: "{{actualKb}} KB ang larawang iyon. Ang limitasyon ay {{limitKb}} KB.",
    removeBannerConfirmTitle: "Alisin ang banner ng bukid?",
    removeBannerConfirmBody:
      "Nilalaktawan ang splash hanggang may bagong banner na ma-upload.",
    removeBannerConfirmLabel: "Alisin ang banner",

    // Localization form
    localizationSectionHeading: "Localization",
    countingSalesSectionHeading: "Pagbibilang at mga benta",
    dateTimeFormatsSectionHeading: "Mga format ng petsa at oras",
    farmNameLabel: "Pangalan ng bukid",
    timezoneLabel: "Time zone",
    timezoneUnknownWarning:
      "Hindi kilala ng browser na ito ang time zone na iyon, kaya susundin "
      + "ng mga petsa dito ang device sa halip na ang bukid. Pumili ng isa "
      + "sa listahan.",
    localeLabel: "Locale",
    currencyLabel: "Currency",
    currencyLockedNote:
      "Naka-fix ang currency sa {{code}}: may mga halaga na itong naitala "
      + "sa currency na ito. Hindi na muling pinepresyuhan ang naitalang "
      + "pera, kaya kung babaguhin ito, magkakaiba na ang ibig sabihin ng "
      + "bawat naka-save na total.",
    unitSystemLabel: "Sistema ng yunit",
    defaultStepperUnitLabel: "Yunit ng pagbilang sa Daily Entry",
    defaultStepperUnitHint:
      "Kung magkano ang ibinibilang ng mga +/− na button ng Daily Entry para sa lahat sa "
      + "bukid na ito — halimbawa Tray para magbilang bawat tray (30 itlog) sa halip na "
      + "isa-isang itlog. Maaaring pumili ang bawat tao ng kanilang sarili sa kanilang Account screen.",
    workerSaleAllocationPolicyLabel: "Paglalaan ng benta ng manggagawa",
    workerSaleAllocationPolicyHint:
      "Kinokontrol kung saang mga lote ng itlog maaaring kumuha ng stock ang "
      + "benta ng isang nakatalagang plain Worker. Nakatalagang kawan lang "
      + "ang default; ang mga may-ari ay maaaring pumili ng lahat "
      + "ng kawan sa bukid.",
    // #727
    maxDiscountPercentLabel: "Pinakamataas na diskwento",
    maxDiscountPercentHint:
      "Ang pinakamalaking diskwento na maaaring ilagay ng isang user na Benta o "
      + "Manggagawa sa isang linya ng benta, bilang buong porsyento ng presyo sa "
      + "listahan ng linyang iyon. Iwanang blangko para walang limitasyon. Hindi pareho "
      + "ang 0 at ang blangko: ibig sabihin nito ay walang maibibigay na diskwento ang "
      + "mga tauhan ng benta. Palaging maaaring kumpirmahin ng isang Owner o Manager "
      + "ang order na lalampas dito.",
    firstDayOfWeekLabel: "Unang araw ng linggo",
    followLocaleOption: "Sundin ang locale",
    paletteLegend: "Paleta ng bukid",
    paletteHint:
      "Ang accent color para sa lahat sa bukid na ito. Pipiliin pa rin ng "
      + "bawat tao ang sarili nilang light mode o night mode.",
    palettePreviewHint: "Preview ito. Piliin ang {{save}} para panatilihin ang paletang ito.",
    paletteAubergine: "Talong",
    paletteForest: "Kagubatan",
    paletteSlate: "Slate",
    paletteTerracotta: "Terracotta",
    dateFormatLabel: "Format ng petsa",
    timeFormatLabel: "Format ng oras",
    customFormatOption: "Custom…",
    customDateFormatLabel: "Custom na format ng petsa",
    customTimeFormatLabel: "Custom na format ng oras",
    savingButton: "Sine-save…",
    saveButton: "I-save ang mga setting",
    effectNote:
      "Agad na naaapektuhan ang lahat ng bahagi ng time zone kapag "
      + "na-save na ito. Ang locale, sistema ng yunit, at ang mga override "
      + "sa format ay naitala laban sa bukid at magtatakda kung paano "
      + "ipapakita ang mga halaga, petsa, at sukat kapag dumating na ang "
      + "format na iyon.",
    saveScopeNote: "Hiwalay ang mga aksyon sa larawan mula sa I-save ang mga setting.",
    savedMessage: "Na-save ang mga setting.",

    // Imperative messages
    versionConflictMessage:
      "May ibang taong nagbago ng mga setting na ito habang bukas ang "
      + "screen na ito. I-reload at subukan ulit.",
    saveReadBackFailedMessage:
      "Na-save. Hindi na-basa ulit ng screen na ito ang mga setting — "
      + "i-reload ang page bago mag-save ulit.",
    refreshFailedMessage:
      "Na-save. Hindi na-detect ng ibang bahagi ng app ang pagbabago — "
      + "i-reload ang page para masiguro na naaplay ito sa lahat ng lugar.",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Users screen. Keys mirror en.ts users exactly, including the
  // {{label}}/{{email}}/{{role}} placeholders.
  // "flock" translated as "kawan" (the standard Filipino word for a flock of
  // birds) throughout, rather than kept as an English loanword — flag for
  // native review to confirm against local farm-software usage.
  users: {
    heading: "Mga User",
    entitySingular: "User",
    newUserButton: "Bagong user",
    roleDescription:
      "Itinatala ng mga manggagawa ang trabaho ng araw (opsyonal na "
      + "nakalimita sa mga naka-assign na kawan). Ginagawa rin ng mga "
      + "Manager ang pagtatama, pag-void, at pamamahala sa mga operational catalog. Ang Benta ang "
      + "humahawak sa customer, order, at bayad. Nakikita ng Read-only ang "
      + "stock, history, at reports. Ginagawa ng Admin (may-ari) ang lahat, "
      + "kasama ang Mga Setting ng Bukid, pagkakakilanlan ng bukid, at pamamahala ng mga user.",

    // Create-user dialog
    emailFieldLabel: "Email *",
    passwordFieldLabel: "Password (min 12 na karakter) *",
    nameFieldLabel: "Pangalan",
    roleFieldLabel: "Tungkulin",
    adminRoleOption: "{{label}} (may-ari)",
    createUserButton: "Gumawa ng user",

    // #308/#360 — muling pagkumpirma ng password (machine-drafted, pending native review)
    stepUpFieldLabel: "Ang kasalukuyan mong password *",
    // #1279 — the step-up dialogs' code field; the full auth:secondFactorCode
    // label does not fit there at 390px. The field adds its own asterisk.
    stepUpCodeFieldLabel: "Authenticator o recovery code",

    // Users table
    emailColumnHeader: "Email",
    nameColumnHeader: "Pangalan",
    roleColumnHeader: "Tungkulin",
    statusColumnHeader: "Katayuan",
    editButton: "i-edit",
    resetPasswordButton: "password",
    changeRoleButton: "tungkulin",
    changeRoleSubmitButton: "Palitan ang tungkulin",
    changeEmailButton: "palitan ang email",
    changeEmailSubmitButton: "Palitan ang email",
    flocksButton: "mga kawan",
    disabledBadge: "Naka-disable",
    disableButton: "i-disable",
    enableButton: "i-enable",

    // Flock-access dialog
    flockAccessTitle: "Access sa kawan — {{email}}",
    flockAccessHint:
      "Walang assignment = puwedeng magtala ang manggagawa para sa kahit "
      + "anong kawan. Ang unang assignment ang naglilimita sa kanila sa mga "
      + "nakalistang kawan lang.",
    noAssignmentsMessage: "Walang assignment — access sa buong account.",
    removeAssignmentButton: "alisin",
    assignFlockButton: "Mag-assign ng kawan",
    flockLabel: "Kawan",
    selectFlockOption: "Pumili ng kawan",
    doneButton: "Tapos na",
    // #612
    retainedAssignmentsHint:
      "Hindi na plain Worker ang taong ito, kaya walang epekto ang mga "
      + "nakatalagang kawan na ito sa kanyang access. Puwede pa rin itong alisin.",
    inactiveAssignmentLabel: "inactive",
    assignmentsWorkerOnlyHint: "Ang pag-assign ng kawan ay para lang sa plain Worker.",
    farmWideAssignmentLabel: "buong sakahan",
    assignmentFlockUnavailable: "Hindi na available ang kawan na ito.",

    // Edit-user dialog
    editUserTitle: "I-edit ang user — {{email}}",
    clearNameHint: "Iwanang blangko para burahin ang pangalan.",

    // Set-password dialog
    setPasswordTitle: "Itakda ang password — {{email}}",
    passwordDialogHint:
      "Hindi mo kailangan ang kasalukuyan nilang password. Kapag itinakda "
      + "mo ito, ma-si-sign out sila sa lahat ng device — sabihin nang "
      + "direkta sa kanila ang bagong password.",
    newPasswordFieldLabel: "Bagong password (min 12 na karakter) *",
    confirmPasswordFieldLabel: "Kumpirmahin ang bagong password *",
    setPasswordButton: "Itakda ang password",

    // Change-role dialog
    changeRoleTitle: "Palitan ang tungkulin — {{email}}",
    roleDialogHint:
      "Ang pagpapalit ng tungkulin ng isang tao ay nag-sa-sign out sa "
      + "kanila sa lahat ng device. Hindi puwedeng i-demote ang huling "
      + "Owner ng account, at hindi mo mapapalitan ang sarili mong "
      + "tungkulin — humingi ng tulong sa ibang Owner.",

    changeEmailTitle: "Palitan ang email — {{email}}",
    changeEmailHint:
      "Ang address na ito agad ang gagamitin ng user sa susunod na pag-sign in at matatapos ang mga bukas nilang session. "
      + "Walang ipinapadalang confirmation email.",
    loginEmailFieldLabel: "Email sa pag-sign in",
    duplicateEmailMessage: "May user nang gumagamit ng email na ito.",
    lastOwnerEmailMessage: "Magdagdag muna ng pangalawang Owner bago palitan ang sarili mong email sa pag-sign in.",

    // #356 — ang iisang disable/enable dialog (machine-drafted, pending
    // native review): ang dialog mismo ANG kumpirmasyon.
    disableStepUpTitle: "I-disable — {{email}}",
    enableStepUpTitle: "I-enable — {{email}}",
    disableSubmitButton: "I-disable",
    enableSubmitButton: "I-enable",
    disableWarningBody:
      "Ma-si-sign out sila sa lahat ng device kaagad at hindi na "
      + "makakapag-sign in hangga't hindi mo sila na-e-enable ulit.",
    disableReasonFieldLabel: "Dahilan (opsyonal)",

    // Imperative messages
    createSuccessMessage: "Nagawa ang {{role}} account para sa {{email}}.",
    passwordMismatchMessage: "Hindi magkatugma ang mga password.",
    passwordSetMessage: "Naitakda ang password para sa {{email}}. Na-sign out na sila sa lahat ng lugar.",
    updatedMessage: "Na-update ang {{email}}.",
    roleChangedMessage: "Si {{email}} ay {{role}} na ngayon.",
    emailChangedMessage: "Napalitan ang email sa pag-sign in at naging {{email}}.",
    userDisabledMessage: "Na-disable si {{email}}.",
    userEnabledMessage: "Na-enable ulit si {{email}}.",

    twoFactorField: "Two-factor authentication",
    twoFactorOnBadge: "Naka-on",
    twoFactorOffBadge: "Naka-off",
    resetTwoFactorButton: "i-reset ang two-factor",
    resetTwoFactorTitle: "I-reset ang two-factor authentication?",
    resetTwoFactorSubmitButton: "I-reset ang two-factor",
    resetTwoFactorWarningBody:
      "Hihinto sa paggana ang kanilang authenticator app at mga recovery code, at ma-si-sign out sila "
      + "sa lahat ng device at nakakonektang app. Sa susunod nilang pag-sign in, password lang ang gagamitin "
      + "nila, at puwede nilang i-set up ulit ang two-factor authentication.",
    confirmItsYouHeading: "Kumpirmahin na ikaw ito",
    signedInAsCaption: "Naka-sign in bilang {{email}}",
    twoFactorResetMessage: "Na-reset ang two-factor authentication ni {{email}}.",
    // Either factor reset whose target is gone (a 404).
    userNotFoundError: "Hindi nakita ang user na ito. I-reload ang page.",
    // #1284 — an Owner removes another user's passkeys (#1283 "Users A").
    passkeysField: "Mga passkey",
    passkeysNone: "Wala",
    passkeysRegistered_one: "{{count}} naka-register",
    passkeysRegistered_other: "{{count}} naka-register",
    removePasskeysButton: "alisin ang mga passkey",
    // {{name}} is the target's display name, else their email, DATA.
    removePasskeysTitle: "Alisin ang mga passkey ni {{name}}?",
    removePasskeysSubmitButton: "Alisin ang mga passkey",
    removePasskeysWarningBody_one:
      "Aalisin ang kanyang passkey. Matatapos ang bawat session at connected app ng user na ito, kasama ang kanyang kasalukuyang device.",
    removePasskeysWarningBody_other:
      "Aalisin ang lahat ng {{count}} passkey. Matatapos ang bawat session at connected app ng user na ito, kasama ang kanyang kasalukuyang device.",
    removePasskeysNote:
      "Mananatili ang kanyang authenticator app at mga recovery code. Hiwalay na aksyon ang pag-reset ng two-factor authentication.",
    passkeysRemovedMessage: "Inalis ang mga passkey ni {{email}}. Natapos ang bawat session at connected app ng user na ito.",
    ownPasskeysHint: "Pamahalaan ang sarili mong mga passkey sa Account / Seguridad.",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Expenses screen. Keys mirror en.ts expenses exactly, including the
  // {{name}}/{{count}}/{{amount}}/{{code}}/{{date}}/{{description}}
  // placeholders.
  expenses: {
    intro: "Itala ang gastos sa bukid, suriin ang kabuuan ng panahon, pamahalaan ang mga kategorya, at iwasto ang talaan ng pag-audit.",
    ledgerCaption: "Nananatili ang pinagmulan ng mga pagwawasto",
    contextLabel: "Konteksto ng gastos",
    periodHeading: "Kabuuan ng panahon",
    ledgerHeading: "Talaan ng mga gastos",
    wholePeriod: "Buong napiling panahon, kasama ang mga row na hindi pa na-load.",
    title: "Mga Gastos",
    addButton: "Magdagdag ng gastos",
    detailsDialogTitle: "{{date}} · {{description}}",
    filtersTitle: "Mga filter",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages
    expenseRecordedMessage: "Naitala ang gastos.",
    expenseCorrectedMessage: "Naitama ang gastos.",
    conflictRebindMessage:
      "Binago ng ibang tao ang gastos na ito — ipinapakita na ngayon ng "
      + "form ang pinakabagong mga value; i-apply ulit ang iyong pagtatama.",
    categoryCreatedMessage: "Nagawa ang kategorya.",
    categoryDeactivatedMessage: "Na-deactivate ang kategoryang \"{{name}}\".",
    categoryReactivatedMessage: "Na-reactivate ang kategoryang \"{{name}}\".",

    // Amount-parsing validation
    enterValidAmount: "Maglagay ng valid na halaga.",
    noDecimalPlaces: "Walang decimal ang currency na ito.",
    atMostDecimals: "Pinakamarami {{count}} decimal para sa currency na ito.",
    enterAmountGreaterThanZero: "Maglagay ng halagang higit sa zero.",

    // Filters
    fromLabel: "Mula",
    toLabel: "Hanggang",
    categoryLabel: "Kategorya",
    allCategoriesOption: "Lahat ng kategorya",
    hideCategoriesButton: "itago ang mga kategorya",
    manageCategoriesButton: "Pamahalaan ang mga kategorya",
    periodTotalLabel: "Kabuuan sa panahong ito: {{amount}}",

    // Category-management panel
    categoriesHeading: "Mga kategorya ng gastos",
    newCategoryButton: "Bagong kategorya",
    newCategoryDialogTitle: "Bagong kategorya ng gastos",
    categoryNameLabel: "Pangalan ng kategorya",
    addCategoryButton: "Magdagdag ng kategorya",
    deactivatedSuffix: " (naka-deactivate)",
    deactivateButton: "i-deactivate",
    reactivateButton: "i-reactivate",
    noCategoriesMessage: "Wala pang kategorya — magdagdag ng isa sa itaas.",

    // Record-expense form
    recordExpenseHeading: "Magtala ng gastos",
    dateLabel: "Petsa",
    pickOption: "— pumili —",
    descriptionLabel: "Deskripsyon",
    amountLabel: "Halaga ({{code}})",
    flockOptionalLabel: "Kawan (opsyonal)",
    noneOption: "— wala —",
    // #512 T038 — the row-owned flock's exact read failed (machine draft,
    // pending native review).
    flockUnavailable: "Hindi na available ang kawan ng gastos na ito.",
    noteOptionalLabel: "Tala (opsyonal)",
    recordExpenseButton: "Itala ang gastos",
    addCategoryFirstMessage: "Magdagdag muna ng kategorya — kailangan nito ng bawat gastos.",

    // Correct-expense dialog
    correctExpenseDialogTitle: "Itama ang gastos",
    correctExpenseDialogTitleWithExpense: "Itama — {{date}}, {{description}}",
    saveCorrectionButton: "I-save ang pagtatama",

    // Expenses table
    noExpensesMessage: "Wala pang naitalang gastos.",
    noExpensesMatch: "Walang gastos na tumutugma sa mga filter na ito.",
    showAllTimeButton: "Ipakita ang lahat ng panahon",
    dateHeader: "Petsa",
    categoryHeader: "Kategorya",
    descriptionHeader: "Deskripsyon",
    amountHeader: "Halaga",
    flockHeader: "Kawan",
    noteHeader: "Tala",
    correctButton: "itama",
    loadMoreButton: "mag-load pa",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Customers screen. Keys mirror en.ts customers exactly (no placeholders
  // in this namespace).
  customers: {
    title: "Mga Customer",
    entitySingular: "Customer",
    newCustomerButton: "Bagong customer",

    // Create-customer dialog
    nameFieldLabel: "Pangalan *",
    phoneFieldLabel: "Telepono *",
    emailFieldLabel: "Email",
    addressFieldLabel: "Address",
    noteFieldLabel: "Tala",
    addCustomerButton: "Magdagdag ng customer",

    // Edit-customer dialog (#625)
    editButton: "i-edit",
    editCustomerTitle: "I-edit ang {{name}}",

    // Imperative messages
    loadCustomersErrorMessage: "Hindi na-load ang mga customer.",
    loadBalancesErrorMessage: "Hindi na-load ang mga balance ng customer.",

    // Customers table
    noCustomersMessage: "Wala pang customer.",
    nameHeader: "Pangalan",
    phoneHeader: "Telepono",
    emailHeader: "Email",
    addressHeader: "Address",
    noteHeader: "Tala",
    outstandingHeader: "Nakabinbin",
    loadMoreButton: "mag-load pa",
  },

  // machine-drafted (#182) — pending native review. Task 28 (B5): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // History screen. Keys mirror en.ts history exactly, including the
  // {{status}}/{{date}}/{{flock}}/{{total}}/{{mortality}}/{{reason}}/{{time}}
  // placeholders. "Daily entry page" (noEntriesMatch) is kept fully in
  // English, matching the existing sales.addCustomerFirst "(Customers page)"
  // precedent of leaving an unexternalized screen's name untranslated until
  // dailyEntry itself is added to TRANSLATED_NAMESPACES. Status-pill labels
  // (statusVoided/statusAdjusted/statusLocked/statusSubmitted/statusDraft)
  // reuse the same words already chosen for enums.status.* for consistency.
  history: {
    contextLabel: "Konteksto ng na-load na kasaysayan",
    windowLabel: "Saklaw",
    allDates: "Lahat ng petsa",
    loadedRecords: "Mga na-load na tala",
    reconciliation: "Pagtutugma",
    reconciliationLine: "{{total}} nakolekta − {{cracked}} basag − {{dirty}} marumi − {{discarded}} itinapon = {{sellable}} naibebenta {{comparison}} {{graded}} nagrado",
    loadingTitle: "Kasaysayan",
    title: "Kasaysayan ng araw-araw na entry",

    intro:
      "Puwedeng i-adjust o i-void dito ang mga naisumite at naka-lock na "
      + "entry — awtomatikong susunod ang stock at ang rekord ng manok; "
      + "hindi na gumagalaw ang mga itlog na nabenta na. Palaging "
      + "kailangan ng dahilan.",

    concurrentConflictMessage:
      "Kababago lang ng entry na ito sa ibang lugar — na-reload na ang listahan; subukan ulit.",
    loadFlocksGradesFailed: "Hindi na-load ang mga kawan/grado.",
    loadEntriesFailed: "Hindi na-load ang mga entry.",
    conflictRebindMessage:
      "Binago ng ibang tao ang entry na ito — ipinapakita na ngayon ng "
      + "form ang pinakabagong mga value; i-apply ulit ang iyong pagtatama.",
    nothingToAdjustMessage: "{{status}} na ngayon ang entry na ito — wala nang puwedeng i-adjust.",
    conflictRebindFailedMessage:
      "Binago ng ibang tao ang entry na ito at hindi na-load ang "
      + "pinakabagong halaga nito — isara ang form at subukan ulit.",
    gradesMustReconcileMessage:
      "Dapat magkapareho ang mga na-grade na dami sa kabuuang itlog na bawas ang basag, marumi, at tinapon.",
    entryAdjustedMessage: "Na-adjust ang entry — na-update ang stock at ang rekord ng manok para tumugma.",
    voidConfirmTitle: "I-void ang entry ng {{date}} para sa {{flock}}?",
    voidConfirmBody:
      "Mawawalan ng laman ang mga lote ng itlog nito at mababaliktad ang "
      + "mga namatay dito. Mananatiling Na-void ang entry. Tatanggihan "
      + "kung nabenta na ang alinman sa mga itlog nito.",
    voidConfirmLabel: "I-void ang entry",
    entryVoidedMessage: "Na-void ang entry — nawalan ng laman ang mga lote ng itlog nito at nabaliktad ang mga namatay dito.",
    voidConflictMessage: "Binago ng ibang tao ang entry na ito — tingnan ang listahan at subukan ulit.",

    // Filters
    flockLabel: "Kawan",
    allFlocksOption: "Lahat ng kawan",
    fromLabel: "Mula",
    toLabel: "Hanggang",
    rowFlockUnavailable: "Hindi na available ang kawan na ito.",

    // Adjust dialog
    detailsDialogTitle: "{{date}} · {{flock}}",
    adjustDialogTitle: "I-adjust ang entry",
    adjustDialogTitleWithEntry: "I-adjust — {{date}}, {{flock}}",
    previouslyAdjusted:
      "Na-adjust na dati (kabuuan {{total}}, mortalidad {{mortality}} — \"{{reason}}\").",
    // Ang dalawang hakbang, mga label ng bilang at ang reconciliation chip ay
    // galing sa `dailyEntry` namespace (iisang form).
    inactiveGradeSuffix: " (hindi aktibo)",
    reasonLabel: "Dahilan *",
    saveAdjustmentButton: "I-save ang pag-adjust",

    noEntriesMatch: "Walang tugmang entry — magtala ng isa sa Daily entry page.",
    noEntriesMessage: "Wala pang entry — magtala ng isa sa Daily entry page.",

    // Entries table
    dateHeader: "Petsa",
    flockHeader: "Kawan",
    statusHeader: "Katayuan",
    totalHeader: "Kabuuan",
    // NOTE (flag for native review): "cr/di/ds" abbreviates the English
    // cracked/dirty/discarded; re-abbreviated here to the initials of the
    // Filipino words (basag/marumi/tapon → b/m/t) — confirm this reads
    // clearly as a table-header abbreviation.
    lossesHeader: "Nasira (b/m/t)",
    // #396 — machine-drafted, pending native review (#182).
    conditionHeader: "May depekto",
    mortalityHeader: "Mortalidad",
    gradedHeader: "Na-grade",
    editButton: "i-edit",
    adjustButton: "i-adjust",
    voidButton: "i-void",
    loadMoreButton: "mag-load pa",
    rowSummary: "<strong>{{total}}</strong> kabuuan · <strong>{{losses}}</strong> nasira · <strong>{{deaths}}</strong> namatay",
    // Tagalog marks no number on the noun, so both forms are the same string.
    rowSummary_one: "<strong>{{total}}</strong> kabuuan · <strong>{{losses}}</strong> nasira · <strong>{{deaths}}</strong> namatay",

    // Entry-status pills
    statusVoided: "Na-void",
    statusAdjusted: "Na-adjust",
    statusLocked: "Naka-lock",
    lockedAt: "Naka-lock {{time}}",
    statusSubmitted: "Naisumite",
    statusDraft: "Draft",
  },

  // machine-drafted (#182) — pending native review. Task 28 (B5): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Reports screen. Keys mirror en.ts reports exactly, including the
  // {{count}}/{{revenue}}/{{paid}}/{{outstanding}}/{{total}}/{{expenses}}/
  // {{profit}} placeholders and the <strong> tag in profitLine. "Hen-days" /
  // "Hen-day %" kept as English loanwords (technical poultry-industry
  // metric, no settled short Filipino term) — flag for native review, same
  // treatment as settings.timezoneLabel above. "cost-of-goods" /
  // "inventory valuation" in profitFootnote kept partially in English for
  // the same reason.
  reports: {
    previousPercent_one: "{{value}}% kumpara sa nakaraang {{days}} araw",
    previousPercent_other: "{{value}}% kumpara sa nakaraang {{days}} araw",
    previousPoints_one: "{{value}} pp kumpara sa nakaraang {{days}} araw",
    previousPoints_other: "{{value}} pp kumpara sa nakaraang {{days}} araw",
    revenueRowLabel: "Kita",
    eggsSoldRowLabel: "Naibentang itlog",
    title: "Mga Ulat",
    fromLabel: "Mula",
    toLabel: "Hanggang",
    // #1308 — machine-drafted, pending native review (#182). Ang mga salitang
    // ginagamit ng tulong at glossary para sa dalawang tab (#688).
    productionTab: "Produksyon",
    moneyTab: "Pera",

    productionHeading: "Araw-araw na produksyon",
    productionCaption: "Orihinal na detalyeng maa-audit",
    gradeUnit: "itlog",
    dateHeader: "Petsa",
    eggsHeader: "Itlog",
    lossesHeader: "Nasira (b/m/t)",
    sellableHeader: "Maibebenta",
    // #1297 — machine-drafted, pending native review (#182). Reuses the page's
    // own words for the two tiles the rates belong to.
    sellablePctHeader: "Maibebenta %",
    lossPctHeader: "Nasira %",
    // #396 — basag/marumi na itlog na naging stock sa halip na malugi.
    // Machine-drafted, pending native review (#182).
    conditionHeader: "May depekto",
    deathsHeader: "Namatay",
    henDaysHeader: "Hen-days",
    recordedHenDaysHeader: "May tala",
    ratedEggsHeader: "Itlog na binilang",
    henDayPctHeader: "Hen-day %",
    henDayOver100: "Lampas sa 100%: mas maraming itlog ang naitala kaysa sa mga ibon sa talaan ng ibon. Suriin ang bilang ng ibon ng mga kawan.",
    periodRowLabel: "Panahon",
    gradeTotalsLabel: "Naitalang kabuuan ayon sa grado",
    // #1299 — machine-drafted, pending native review (#182). Reuses the page's
    // own words: "kawan" is the established flocks word, "Nasira" the losses
    // column's.
    flockHeading: "Ayon sa kawan",
    flockCaption: "Mga kawang may tala sa range",
    flockHeader: "Kawan",
    flockLossesHeader: "Nasira",
    // #1299 — "Paglagay" is the established word for the placement date
    // (tl.ts placedLabel/placedHeader). Machine-drafted, pending native review (#182).
    flockPlacedLabel: "Paglagay",
    // #1308 — machine-drafted, pending native review (#182). {{count}} is the
    // number of flocks that filed in the range; also passed for plural
    // selection and deliberately not rendered (as salesSummary).
    showAllFlocksButton: "Ipakita lahat ({{count}})",

    moneyHeading: "Pera",
    salesSummary:
      "{{confirmed}} kumpirmadong order — kita {{revenue}}, nabayaran {{paid}}, nakabinbin {{outstanding}}",
    salesVoidedSuffix: " ({{voided}} na-void)",
    expensesRowLabel: "Gastos",
    expensesNone: "wala pang naitala",
    expensesTotalSuffix: " — kabuuan {{total}}",
    // #1298 — {{total}} is profit.feedCostMinorUnits, pre-formatted (DATA).
    // Machine-drafted, pending native review (#182).
    feedCostPerDozenRowLabel: "Gastos sa pakain kada dosena",
    feedCostLine: "{{total}} ng pakain naitala sa range",
    profitRowLabel: "Kita (payak)",
    profitLine: "kita {{revenue}} − gastos {{expenses}} = <strong>{{profit}}</strong>",
    profitFootnote:
      "Ang \"payak\" na kita ay ang nakumpirmang kita bawas ang mga "
      + "naitalang gastos — walang cost-of-goods o valuation ng imbentaryo.",
  },

  // machine-drafted (#182) — pending native review. Task 29 (B5): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Audit screen. Keys mirror en.ts audit exactly (no placeholders in this
  // namespace — the action/entity table cells route through the already-
  // translated enums:auditAction.*/entityType.* labels, not this
  // namespace). "corrective"/"destructive"/"configuration" kept as English
  // loanword adjectives in intro (matching the loanword-heavy register
  // elsewhere in this file, e.g. sales.confirmOrderButton); "Audit Log"
  // kept as a loanword heading, same treatment as settings.localeLabel.
  audit: {
    eyebrow: "Rekord na read-only",
    heading: "Audit Log",
    intro:
      "Bawat corrective, destructive, o configuration na pagbabago — sino "
      + "ang gumawa, kailan, at bakit. Isinusulat ang mga row kasabay ng "
      + "pagbabago mismo at hindi na ito ine-edit pa.",
    scopedHeading: "Kasaysayan ng {{entityType}}",
    scopedHeadingFallback: "Kasaysayan ng record",
    utcTimestampsCaption: "Mga UTC timestamp",
    scopeRetainedCaption: "Nananatili ang saklaw ng record kapag nililinis ang mga filter",
    previewRecordHistoryLabel: "I-preview ang kasaysayan ng isang record",
    connectedAppsOnlyLabel: "Mga aksyon lang sa pamamagitan ng mga nakakonektang app",
    viaConnectedApp: "sa pamamagitan ng {{app}}",
    unnamedConnectedApp: "isang app na walang pangalan",
    selectedConnectedApp: "ang napiling app",
    showOnlyAppButton: "Ipakita lang ang {{app}}",
    showOnlyThisAppButton: "Ipakita lang ang app na ito",
    connectedAppPivotCaption: "Mga aksyon lang sa pamamagitan ng {{app}} ang ipinapakita.",
    entityTypeFilterLabel: "Uri ng record",
    allEntityTypesOption: "Lahat ng uri",
    actionFilterLabel: "Aksyon",
    allActionsOption: "Lahat ng aksyon",
    detailsHeader: "Detalye",
    closeInspector: "Isara ang inspector",
    detailsAtList: "sa listahang presyo na {{amount}}",
    detailsAtPrice: "sa {{amount}}",
    detailsListParen: "(listahan {{amount}})",
    detailsNoListPrice: "(walang listahang presyo)",
    // #756 — tumutugma nang eksakto sa sales:discountReasonSummary(WithNote)
    // para pareho ang pagtawag sa parehong control sa dalawang screen.
    detailsDiscountReason: "Dahilan ng diskwento: {{reason}}",
    detailsDiscountReasonWithNote: "Dahilan ng diskwento: {{reason}} ({{note}})",
    fromLabel: "Mula",
    toLabel: "Hanggang",
    emptyMessage: "Wala pang audit event.",
    scopedEmptyMessage: "Wala pang audit event para sa record na ito.",
    filteredEmptyMessage: "Walang audit event na tumutugma sa mga filter na ito.",
    recordTypeEmptyMessage: "Walang audit event para sa uri ng record na ito na tumutugma sa mga filter na ito.",
    scopedFilteredEmptyMessage: "Walang audit event para sa record na ito na tumutugma sa mga filter na ito.",
    loadMoreButton: "mag-load pa",
  },

  // machine-drafted (#182) — pending native review. Task 30 (B5): new
  // namespace, backfilling tl so Tagalog mode renders translated text on the
  // Export screen. Keys mirror en.ts export exactly (no placeholders in
  // this namespace). The "dataset.<slug>" keys are DISPLAY labels for the
  // dataset picker (the wire value stays the raw slug) — translated to
  // natural Filipino per the task brief.
  export: {
    eyebrow: "Ang datos ng iyong farm",
    heading: "Export",
    intro:
      "I-download ang datos ng iyong account bilang mga CSV file — isang "
      + "manual na backup na puwede mong itago kahit saan. Ang mga "
      + "halagang pera ay ine-export sa minor units (sentimo) kasama ang "
      + "currency nito, eksakto gaya ng pagkaka-save.",

    fullBackupHeading: "Buong backup",
    fullBackupButton: "I-download ang buong backup (zip)",
    fullBackupHint: "Isang zip na may lahat ng dataset sa ibaba kasama ang manifest ng bilang ng row.",
    preparingButton: "Naghahanda…",

    singleDatasetsHeading: "Mga indibidwal na dataset",
    datasetHint: "Pumili ng isang dataset. Available pa rin sa itaas ang buong backup.",
    datasetLabel: "Dataset",
    downloadCsvButton: "I-download ang CSV",

    "dataset.flocks": "Mga kawan",
    "dataset.bird-movements": "Mga paggalaw ng manok",
    "dataset.daily-entries": "Mga araw-araw na entry",
    "dataset.daily-entry-grades": "Mga grado ng araw-araw na entry",
    "dataset.egg-grades": "Mga grado ng itlog",
    "dataset.egg-lots": "Mga lote ng itlog",
    "dataset.customers": "Mga customer",
    "dataset.sales-orders": "Mga order ng benta",
    "dataset.sales-order-items": "Mga item ng order ng benta",
    "dataset.sales-order-allocations": "Mga allocation ng order ng benta",
    "dataset.payments": "Mga bayad",
    "dataset.inventory-items": "Mga item sa imbentaryo",
    "dataset.inventory-lots": "Mga lote ng imbentaryo",
    "dataset.inventory-movements": "Mga paggalaw ng imbentaryo",
    "dataset.feed-usages": "Mga paggamit ng feed",
    "dataset.water-usages": "Mga paggamit ng tubig",
    "dataset.expense-categories": "Mga kategorya ng gastos",
    "dataset.expenses": "Mga gastos",
    "dataset.egg-inventory-movements": "Mga paggalaw ng imbentaryo ng itlog",
    "dataset.audit-events": "Mga audit event",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling tl for the closed-vocabulary enum labels
  // (status/role/waterSource/waterUnit/gradeType/inventoryCategory/
  // inventoryMovement/flockMovement/stockMovement/unitSystem/weekday)
  // consumed through enums.ts, so Settings' unit-system/weekday pickers and
  // Users' role values render translated text too. Keys mirror en.ts enums
  // exactly (flat "family.RawValue" strings, keySeparator:false — see
  // en.ts's enums header comment). waterUnit.L/waterUnit.gal are left as the
  // literal unit symbols (unchanged across en/es/tl), matching en's own
  // comment.
  // role.Admin/role.Manager/role.ReadOnly and a handful of inventory/stock
  // terms (gradeType.Custom, inventoryCategory.Packaging, stockMovement.
  // Reconciliation) are kept as English loanwords — common register in PH
  // farm/business software, same treatment as sales.methodCash/methodCard
  // above; flagged for native review alongside role.Worker ("Manggagawa")
  // and role.Sales ("Benta", matching sales.title) which WERE translated.
  enums: {
    // status
    "status.Active": "Aktibo",
    "status.Inactive": "Hindi Aktibo",
    "status.Draft": "Draft",
    "status.Submitted": "Naisumite",
    "status.Locked": "Naka-lock",
    "status.ManagerAdjusted": "Na-adjust",
    "status.Voided": "Na-void",
    "status.Confirmed": "Kumpirmado",
    "status.Shipped": "Ipinadala",
    "status.Invoiced": "Na-invoice",
    "status.Cancelled": "Kinansela",
    "status.Depleted": "Naubos",
    "status.Archived": "Naka-archive",

    // role
    "role.Worker": "Manggagawa",
    "role.Admin": "Admin",
    "role.Manager": "Manager",
    "role.Sales": "Benta",
    "role.ReadOnly": "Read-only",

    // discount reason (SalesPage confirm dialog) — DiscountReasonCode.
    "discountReason.Volume": "Malaking dami",
    "discountReason.DamagedStock": "Sirang stock",
    "discountReason.LongStandingCustomer": "Matagal nang kliyente",
    "discountReason.ManagerApproved": "Aprubado ng manager",
    "discountReason.Other": "Iba pa",

    // list price basis (SalesPage) — ListPriceBasis.
    "listPriceBasis.Recorded": "Naitala ang presyo sa listahan",
    "listPriceBasis.ProductUnpriced": "Walang presyo sa listahan",
    "listPriceBasis.PreDating": "Hindi naitala ang presyo sa listahan",

    // water source
    "waterSource.Well": "Poso",
    "waterSource.Municipal": "Munisipal",
    "waterSource.Tank": "Tangke",
    "waterSource.Other": "Iba pa",

    // water unit — symbols, unchanged
    "waterUnit.L": "L",
    "waterUnit.gal": "gal",

    // grade type
    "gradeType.Size": "Sukat",
    "gradeType.Quality": "Kalidad",
    "gradeType.Custom": "Custom",

    // inventory category
    "inventoryCategory.Feed": "Feed",
    "inventoryCategory.Supplement": "Suplemento",
    "inventoryCategory.Additive": "Aditibo",
    "inventoryCategory.Medication": "Gamot",
    "inventoryCategory.Vaccine": "Bakuna",
    "inventoryCategory.Packaging": "Packaging",
    "inventoryCategory.Bedding": "Higaan",
    "inventoryCategory.Sanitation": "Kalinisan",
    "inventoryCategory.EquipmentPart": "Bahagi ng kagamitan",
    "inventoryCategory.Other": "Iba pa",

    // inventory movement type
    "inventoryMovement.Purchase": "Pagbili",
    "inventoryMovement.Usage": "Paggamit",
    "inventoryMovement.Adjustment": "Pagsasaayos",
    "inventoryMovement.Discard": "Pagtapon",

    // flock (bird) movement type
    "flockMovement.Mortality": "Pagkamatay",
    "flockMovement.Cull": "Pagtanggal",
    "flockMovement.Adjustment": "Pagsasaayos",

    // egg stock movement type
    "stockMovement.Production": "Produksyon",
    "stockMovement.Sale": "Benta",
    "stockMovement.Adjustment": "Pagsasaayos",
    "stockMovement.Discard": "Pagtapon",
    "stockMovement.InternalUse": "Panloob na paggamit",
    "stockMovement.Transfer": "Paglipat",
    "stockMovement.Reconciliation": "Reconciliation",
    "stockMovement.Void": "Na-void",

    // unit system
    "unitSystem.Metric": "Metriko",
    "unitSystem.Imperial": "Imperyal",

    // worker sale-allocation policy — #612
    "workerSaleAllocationPolicy.AssignedFlocksOnly": "Nakatalagang kawan lang",
    "workerSaleAllocationPolicy.AllFarmFlocks": "Lahat ng kawan sa bukid",

    // weekday
    "weekday.Sunday": "Linggo",
    "weekday.Monday": "Lunes",
    "weekday.Tuesday": "Martes",
    "weekday.Wednesday": "Miyerkules",
    "weekday.Thursday": "Huwebes",
    "weekday.Friday": "Biyernes",
    "weekday.Saturday": "Sabado",

    // machine-drafted (#182) — pending native review. Task 29 (B5): audit
    // action + entity type labels for AuditPage. Keys mirror en.ts exactly
    // (flat "auditAction.Entity.Verb" / "entityType.Value" strings,
    // keySeparator:false — see en.ts's auditAction header comment).
    // "Order", "User", "Account", "item", and "conversion" kept as English
    // loanwords, matching the sales/users precedent above; "kawan" (flock),
    // "gastos" (expense), "bayad" (payment), "produkto" (product), "itlog"
    // (egg), and "imbentaryo" (inventory) reuse the vocabulary already
    // established in the sales/users/expenses/customers namespaces.
    "auditAction.DailyEntry.Adjust": "Na-adjust ang araw-araw na entry",
    "auditAction.DailyEntry.Void": "Na-void ang araw-araw na entry",
    "auditAction.SalesOrder.Void": "Na-void ang order ng benta",
    "auditAction.Payment.Void": "Na-void ang bayad",
    "auditAction.Expense.Adjust": "Na-adjust ang gastos",
    "auditAction.ExpenseCategory.Update": "Na-update ang kategorya ng gastos",
    "auditAction.InventoryItem.Adjust": "Na-adjust ang item sa imbentaryo",
    "auditAction.WaterUsage.Correct": "Naitama ang paggamit ng tubig",
    "auditAction.Flock.BirdMovement": "Naitala ang paggalaw ng manok",
    "auditAction.Flock.Update": "Na-update ang kawan",
    "auditAction.Flock.Deplete": "Naubos ang kawan",
    "auditAction.Flock.Archive": "Na-archive ang kawan",
    "auditAction.Flock.Reactivate": "Na-reactivate ang kawan",
    "auditAction.EggGrade.Update": "Na-update ang grado ng itlog",
    "auditAction.EggGrade.Activate": "Na-activate ang grado ng itlog",
    "auditAction.EggGrade.Deactivate": "Na-deactivate ang grado ng itlog",
    "auditAction.User.Create": "Nagawa ang user",
    "auditAction.User.Update": "Na-update ang user",
    "auditAction.User.PasswordSet": "Naitakda ang password",
    "auditAction.User.PasswordChanged": "Napalitan ang password",
    "auditAction.User.BreakGlassReset": "Emergency na pag-reset ng password",
    "auditAction.User.RecoveryCodeUsed": "Ginamit ang recovery code",
    "auditAction.User.TwoFactorDisabled": "Na-off ang two-factor authentication",
    "auditAction.User.TwoFactorReset": "Na-reset ang two-factor authentication",
    "auditAction.User.TwoFactorEnabled": "Na-on ang two-factor authentication",
    "auditAction.User.RecoveryCodesRegenerated": "Ginawang muli ang mga recovery code",
    "auditAction.User.PasskeyRegistered": "Nadagdag ang passkey",
    "auditAction.User.PasskeyRenamed": "Pinalitan ang pangalan ng passkey",
    "auditAction.User.PasskeyRemoved": "Inalis ang passkey",
    "auditAction.User.PasskeysRemovedByOwner": "Inalis ng isang Owner ang mga passkey",
    "auditAction.User.PasskeysCleared": "Binura ng operator ang mga passkey",
    "auditAction.User.RoleChanged": "Binago ang tungkulin",
    "auditAction.User.EmailChanged": "Binago ang email sa pag-sign in",
    "auditAction.User.Disabled": "Na-disable ang user",
    "auditAction.User.Enabled": "Na-enable ang user",
    "auditAction.User.FlockAssign": "Na-assign ang kawan sa user",
    "auditAction.User.FlockUnassign": "Na-unassign ang kawan mula sa user",
    "auditAction.User.AppConnected": "Naikonekta ang app",
    "auditAction.User.AppReconnected": "Naikonektang muli ang app",
    "auditAction.User.AppDisconnected": "Na-diskonekta ang app",
    "auditAction.Account.Export": "Na-export ang datos",
    "auditAction.Account.SetLogo": "Na-set ang logo ng bukid",
    "auditAction.Account.RemoveLogo": "Naalis ang logo ng bukid",
    "auditAction.Account.SetBanner": "Na-set ang banner ng bukid",
    "auditAction.Account.RemoveBanner": "Naalis ang banner ng bukid",
    "auditAction.Account.UpdateSettings": "Na-update ang mga setting ng bukid",
    "auditAction.Account.Suspend": "Sinuspinde ang bukid",
    "auditAction.Account.Reactivate": "Muling binuksan ang bukid",
    "auditAction.Account.Provisioned": "Ginawa ang bukid",
    "auditAction.Account.Rename": "Binago ang code ng bukid",
    "auditAction.Product.Create": "Nagawa ang produkto",
    "auditAction.Product.Update": "Na-update ang produkto",
    "auditAction.Product.Activate": "Na-activate ang produkto",
    "auditAction.Product.Deactivate": "Na-deactivate ang produkto",
    "auditAction.EggUnitConversion.Update": "Na-update ang conversion ng yunit ng itlog",
    "auditAction.EggLot.Movement": "Na-write off / na-recount ang stock",
    "auditAction.Flock.Create": "Nagawa ang kawan",
    "auditAction.DailyEntry.Create": "Nagawa ang pang-araw-araw na entry",
    "auditAction.DailyEntry.Update": "Na-edit ang draft ng pang-araw-araw na entry",
    "auditAction.DailyEntry.Submit": "Naisumite ang pang-araw-araw na entry",
    "auditAction.SalesOrder.AddItem": "Nagdagdag ng linya sa order",
    "auditAction.SalesOrder.UpdateItem": "Binago ang linya ng order",
    "auditAction.SalesOrder.RemoveItem": "Inalis ang linya ng order",
    "auditAction.SalesOrder.Create": "Nagawa ang order ng benta",
    "auditAction.SalesOrder.Confirm": "Nakumpirma ang order ng benta",
    "auditAction.SalesOrder.Cancel": "Kinansela ang order ng benta",
    "auditAction.Expense.Create": "Nagawa ang gastos",
    "auditAction.FeedUsage.Create": "Naitala ang pakain",
    "auditAction.WaterUsage.Create": "Naitala ang tubig",
    "auditAction.InventoryItem.Purchase": "Naitala ang pagbili",
    "auditAction.EggGrade.Create": "Nagawa ang grado ng itlog",
    "auditAction.Customer.Create": "Nagawa ang customer",
    "auditAction.Customer.Update": "Na-update ang customer",

    "entityType.Account": "Account",
    "entityType.Customer": "Customer",
    "entityType.DailyEntry": "Araw-araw na Entry",
    "entityType.EggGrade": "Grado ng Itlog",
    "entityType.EggLot": "Lote ng Itlog",
    "entityType.EggUnitConversion": "Conversion ng Yunit ng Itlog",
    "entityType.Expense": "Gastos",
    "entityType.ExpenseCategory": "Kategorya ng Gastos",
    "entityType.FarmLogo": "Logo ng bukid",
    "entityType.FeedUsage": "Paggamit ng Pakain",
    "entityType.Flock": "Kawan",
    "entityType.InventoryItem": "Item sa Imbentaryo",
    "entityType.Payment": "Bayad",
    "entityType.Product": "Produkto",
    "entityType.SalesOrder": "Order ng Benta",
    "entityType.User": "User",
    "entityType.WaterUsage": "Paggamit ng Tubig",
  },

  // machine-drafted (#182) — pending native review. Task 32 (B6a): HelpPage
  // prose, getting-around through mistakes (INCLUDING the "Fixing mistakes"
  // table). Keys mirror en.ts help exactly, including every <strong>/<em>
  // tag — catalogParity enforces tag parity per key. Screen names in prose
  // reuse this pack's existing nav labels where one exists (e.g. "History",
  // "Stock", "Audit", "Export" kept as English loanwords, "Araw-araw na
  // Tala" for Daily entry, "Mga Kawan" for Flocks) — see nav above.
  // Domain-verb loanwords ("i-void", "i-adjust", "isumite", "i-archive",
  // "ubusin"/"naubos", "kumpirmahin") follow the precedent set in
  // sales/history/flocks above. "Currency"/"Time zone"/"Locale"/"Logo"/
  // "Account"/"Stock"/"History"/"Audit"/"Export"/"Glossary" kept as English
  // loanwords, same treatment as settings/account above (flag for native
  // review). The glossary table (h3 id="glossary") is translated separately,
  // near the end of this block (Task 33, B6b) — tocGlossary above is just
  // the rail's link text.
  help: {
    eyebrow: "Gabay ng user",
    heading: "Tulong",
    lead: "Kung paano gumagana ang Cluckwork, screen by screen — at kung paano mo aayusin ang mga pagkakamali.",
    contentsAriaLabel: "Nilalaman ng tulong",
    contentsEyebrow: "Nilalaman",
    // #657 — paghahanap, index at glossary.
    searchLabel: "Maghanap sa gabay",
    searchPlaceholder: "Mag-type ng termino o paksa",
    searchClear: "I-clear ang paghahanap",
    searchMatches: "Mga tugma para sa “{{query}}”: {{sections}} sa gabay, {{terms}} sa glossary.",
    searchNoMatches: "Walang tumutugma sa “{{query}}”.",
    searchShortcutHint: "Pindutin ang / para maghanap",
    openScreen: "Buksan ang {{screen}}",
    glossaryJumpAriaLabel: "Mga grupo ng glossary",

    glossaryGroupGettingAround: "Paglilibot sa app",
    glossaryGroupSigningIn: "Pag-sign in at kung sino ang may pahintulot",
    glossaryGroupFlocksEntry: "Mga flock at pang-araw-araw na entry",
    glossaryGroupEggsStock: "Mga itlog, grade at stock",
    glossaryGroupSalesMoney: "Benta at pera",
    glossaryGroupSupplies: "Feed, tubig at mga suplay",
    glossaryGroupFarm: "Mga setting at branding ng farm",

    tocGettingAround: "Pag-navigate",
    tocDashboard: "Dashboard",
    tocSigningIn: "Pag-sign in",
    tocDailyLoop: "Ang pang-araw-araw na siklo",
    tocRoles: "Sino ang puwedeng gumawa ng ano",
    tocDialogs: "Pagdagdag at pagtatama",
    tocDailyEntry: "Araw-araw na Tala",
    tocFlocks: "Mga Kawan at Ibon",
    tocGrades: "Mga Grado ng Itlog",
    tocProducts: "Mga Produkto",
    tocStock: "Stock",
    tocInventory: "Mga suplay at imbentaryo",
    tocFeed: "Pakain",
    tocWater: "Tubig",
    tocSales: "Mga Customer at Benta",
    tocReports: "Mga Report",
    tocExpenses: "Mga Gastos",
    tocHistory: "History",
    tocAudit: "Audit Log",
    tocExport: "Export at Backup",
    tocFarmSettings: "Mga Setting ng Bukid",
    tocFarmPalette: "Paleta ng Bukid",
    tocAccount: "Ang Iyong Account",
    tocInstall: "Pag-install sa Telepono",
    tocMistakes: "Pagtatama ng mga Pagkakamali",
    tocGlossary: "Glossary",

    gettingAroundHeading: "Pag-navigate",
    gettingAroundSidebar:
      "Sa computer, nasa <strong>sidebar</strong> sa kaliwa ang bawat screen, nakagrupo ayon sa trabaho.",
    gettingAroundTabs:
      "Sa telepono, Dashboard ang una sa apat na <strong>tab sa ibaba</strong>. Ang tungkulin mo ang "
      + "nagtatakda ng tatlong kasunod. Makikita rin ng manggagawa ang Araw-araw na Tala at ng Benta ang Benta. "
      + "Buksan ang <strong>Higit Pa</strong> para sa iba pang screen.",
    gettingAroundInspector:
      "Sa mga listahan ng setup, pumili ng row para makita ang detalye nito sa ilalim ng table. Sa telepono, nasa inspector na ito ang mga aksyon ng row. Gamitin ang <strong>Isara ang inspector</strong> o Escape para bumalik sa buong listahan. Babalik ang focus sa row na iyon.",
    gettingAroundPageLoading:
      "Sa unang pagkakataong magbukas ka ng screen pagkatapos simulan o i-update ang Cluckwork, maaaring "
      + "sandaling lumabas ang mensahe ng pag-load. Magagamit pa rin ang navigation habang naghihintay ka.",
    gettingAroundErrorScreen:
      "Ang <strong>\"May Nangyaring Mali\"</strong> ay nangangahulugang na-catch ng app ang isang error "
      + "sa halip na mag-iwan sa iyo ng blangkong page. Ligtas ang anumang na-save mo na; maaaring "
      + "kailanganin mong i-type ulit ang kahit anong tina-type mo pa. I-tap ang <strong>I-reload</strong>, "
      + "o <strong>Bumalik sa dashboard</strong> at subukan ulit. Kung paulit-ulit itong nangyayari, buksan "
      + "ang \"Mga detalye ng error\" at magpadala ng screenshot.",
    gettingAroundWhereMessagesAppear:
      "Ang mensahe tungkol sa isang bagay na nabigo ay lumalabas <strong>kung nasaan ang "
      + "trabaho</strong>. Ang pagkabigo ng pop-up na form ay lumalabas sa loob ng form na iyon, katabi ng "
      + "mga field na tinutukoy nito, kaya't ang isang form na ayaw mag-save ay laging nagsasabi kung bakit "
      + "nang hindi nagsasara. Ang pagkabigo ng screen mismo, halimbawa ang listahang hindi ma-load, ay "
      + "lumalabas sa screen sa likod. Kapag isinara mo ang form, nawawala ang mensahe nito, dahil tapos na "
      + "ang pagsubok na iyon. Nananatili ang anumang iniulat ng screen mismo.",
    gettingAroundSearchablePicker:
      "<strong>Picker na may search</strong> ang mga field ng pangalan ng kawan at customer: mag-type para mag-search, gamitin "
      + "ang arrow keys o pointer para tingnan ang mga resulta, at pindutin ang <strong>Enter</strong> o "
      + "i-click ang isang resulta para piliin ito. Ang pag-type ay nag-e-explore lamang — nananatili ang "
      + "dati mong napili hangga't wala kang bagong pinili o pinindot mo ang <strong>Escape</strong> para "
      + "kanselahin. Ipinapakita ng mahabang listahan ang <strong>Mag-load ng higit pa</strong>; ipinapakita "
      + "ng <strong>Subukan ulit</strong> ang isang search o load-more na nabigo. Kapag hindi na mahanap ang "
      + "naalala o naka-link na pangalan, ipinapakita ng field ang <strong>Hindi available</strong> kasama "
      + "ang Subukan ulit.",

    dashboardHeading: "Dashboard",
    dashboardTiles:
      "Ipinapakita ng <strong>Koleksyon ngayong umaga</strong> ang progreso at isang hanay bawat aktibong "
      + "kawan, una ang may <strong>Walang tala</strong>. Gamitin ang <strong>Itala</strong> para sa walang "
      + "tala o <strong>Ituloy</strong> para sa draft. May pahina ang listahan sa loob ng panel, anim na "
      + "bahay-manukan bawat pahina sa telepono at walo sa mas malapad na screen, kaya naaabot ang lahat "
      + "nang hindi umaalis sa Dashboard. Sinasaklaw ng progress bar at ng bilang sa itaas nito ang lahat "
      + "ng bahay-manukan, hindi lang ang pahinang nakikita. Pinagsasama ng buod ngayong umaga ang mga "
      + "bahay na walang tala at ang kabuuan ngayon, kasama ang mga draft.",
    dashboardTrend:
      "Iginuguhit ng <strong>Dami ng itlog bawat inahin</strong> ang itlog bawat araw mula sa report ng "
      + "produksyon, na may <strong>hen-day %</strong> para sa napiling panahon at kung paano ito gumalaw "
      + "kumpara sa naunang panahong kasintagal nito. Ituro ang isang bar, o pumasok sa tsart gamit ang tab "
      + "at gamitin ang mga arrow key, para basahin ito nang mag-isa. Ang araw na isinumite nang walang "
      + "itlog ay may marka sa base. Ang araw na walang nagsumite ay walang laman at mababasang "
      + "<strong>Walang tala</strong>. Ang araw na iilang kawan lang ang nagsumite ay may guhit, dahil ang "
      + "kabuuan nito ay ang pinakamababang naprodyus at hindi ang aktwal na naprodyus. Ang "
      + "<strong>Pinakamataas</strong> at <strong>Average</strong> ay mula lamang sa mga araw na may tala "
      + "ang lahat ng kawan. Kapag walang kumpletong araw sa window, isinusukat ang Pinakamataas sa "
      + "pinakamataas na hindi kumpletong araw at sinasabing \"mga araw na hindi kumpleto lamang\". Ang "
      + "hen-day % ay hinahati sa hen-days ng mga kawang may tala, kaya ang kawang nakalimot ay nagpapaliit "
      + "sa sinusukat, hindi sa mismong porsyento. Pinipili ng <strong>Saklaw</strong> ang window. Piliin "
      + "ang huling 7 o 14 kumpletong araw, o ang <strong>Sariling saklaw…</strong> gamit ang "
      + "<strong>Mula</strong>, <strong>Hanggang</strong> at <strong>Ilapat</strong> hanggang 14 araw. "
      + "Laging isang bar bawat araw ang iginuguhit ng kard na ito, kaya tinatanggihan nito sa form ang mas "
      + "mahabang saklaw sa halip na iguhit sa ibang sukat, at naaalala nito ang pinili mo sa device na "
      + "ito. Palaging nagtatapos kahapon o mas maaga ang window at binibilang lang ang <strong>mga "
      + "naisumiteng araw</strong>. Ang araw na Draft pa ay mababasang Walang tala hanggang maisumite, "
      + "hindi tulad sa Mga Report, kung saan maaaring umabot sa ngayon ang saklaw. Piliin ang "
      + "<strong>Lahat ng kawan</strong> o iisang kawan sa itaas ng tsart para isaklaw ang buong kard sa "
      + "kawang iyon, kasama ang mga bar, ang pagkakumpleto, ang Average, at parehong panahon ng hen-day. "
      + "Kung iisa lang ang accessible na kawan, lalabas ang pangalan nito nang walang picker. "
      + "Binubuksan ng <strong>Palakihin</strong> ang parehong tsart sa buong screen, kung saan "
      + "nag-aalok ang <strong>Saklaw</strong> ng huling 30 tapos na araw o ng <strong>Sariling "
      + "saklaw…</strong> na hanggang 365. Sa itaas ng mga bar ay may mapa ng buong saklaw na may kahong "
      + "nagtatakda sa mga araw na nasa screen: i-scroll o i-swipe ang mga bar para igalaw ito, o pindutin "
      + "ang mapa para tumalon doon. Pinupuno ng saklaw na kasya sa screen ang buong tsart; nag-i-scroll "
      + "ang mas mahaba, at nasa kanang gilid ang pinakabagong araw. Isinasara ito ng <strong>Bumalik sa "
      + "dashboard</strong> o ng Escape, at hindi nagbabago ang sariling window ng kard.",
    dashboardOrders: "Ipinapakita ng <strong>Mga kamakailang order</strong> ang customer, halaga at katayuan, kasama ang bilang at kasalukuyang pangalan ng grado sa unang linya, limang order bawat pahina. Ang pagsulong ng pahina ay kumukuha ng susunod na lima, kaya lumalabas ang kabuuan pagdating ng huling pahina. Ang +N ay bilang ng dagdag na linya. Kapag pinalitan ang pangalan ng grado, magbabago rin ito sa lumang order; bilang lang ang makikita kung hindi available ang grado.",
    dashboardStock: "Ipinapakita ng <strong>Magagamit na stock</strong> ang kabuuan at isang <strong>stacked bar</strong> ayon sa grado, kasunod ang talahanayan ng <strong>Grado</strong>, <strong>Bilang</strong> at <strong>Bahagi</strong>. Itapat ang pointer o ituon ang keyboard sa hanay para markahan ito. Hiwalay na nakalista ang restricted na itlog. Pareho ang mga bilang sa Stock.",

    signingInHeading: "Pag-sign in",
    signingInBasic:
      "Mag-sign in gamit ang <strong>code ng bukid</strong> mo, at pagkatapos ang email at password na "
      + "ni-set up ng iyong administrator. Ang maling password ay nagsasabi lang na "
      + "<strong>Mali ang email o password</strong> — subukan ulit.",
    signingInRateLimit:
      "<strong>Nililimitahan</strong> ng Cluckwork ang mga pagsubok sa pag-sign in mula sa parehong "
      + "lugar, para pabagalin ang pag-guess ng password. Pagkatapos ng sobrang dami ng subok sa loob ng "
      + "ilang minuto, makikita mo ang <strong>\"Sobra na ang subok sa pag-sign in\"</strong>. Hindi iyon "
      + "isang error. Maghintay ng ilang minuto at subukan ulit. Hindi kailanman naaapektuhan ang pagiging "
      + "<em>naka-sign in</em> na.",
    signingInAccountLock:
      "Bukod dito, ang sobrang dami ng maling password para sa <em>isang account</em> ay panandaliang "
      + "nagba-block sa <em>account</em> na iyon. Habang naka-block, kahit ang tamang password ay nagsasabi "
      + "pa rin ng <strong>Mali ang email o password</strong>. Maghintay ng hanggang 15 minuto at subukan "
      + "ulit.",
    signingInSecondFactor:
      "<strong>Two-factor authentication.</strong> Kapag naka-on ito sa iyong account, ang tamang password ay "
      + "unang hakbang lang. Hihingin ng Cluckwork ang 6-digit na <strong>authenticator code</strong> mula sa app "
      + "sa iyong phone. Kung wala ang iyong phone, ilagay ang isa sa iyong mga <strong>recovery code</strong>; "
      + "isang beses lang gumagana ang bawat isa. Ilagay ang code sa loob ng mga 5 minuto: pagkatapos noon, ibabalik ka sa "
      + "pag-sign in kapag isinumite mo ito. Ang maling code ay binibilang sa parehong panandaliang pag-block ng account gaya ng maling password.",
    // #1285 — pag-sign in gamit ang passkey, autofill at ang passkey sa ikalawang hakbang.
    signingInPasskey:
      "<strong>Mga passkey.</strong> Piliin ang <strong>Mag-sign in gamit ang passkey</strong>, o pumili ng passkey "
      + "na iniaalok ng iyong browser sa field na Email. Puwedeng iwanang blangko ang code ng bukid: sinasabi ng passkey "
      + "kung saang farm ito kabilang, at tatandaan ng device na ito ang farm na iyon. Kung may code ng bukid sa field, "
      + "dapat kabilang ang passkey sa farm na iyon. Kapag may passkey ka, unang hakbang lang ang tamang password: "
      + "tapusin gamit ang <strong>Gumamit ng passkey</strong>, o gamit ang authenticator code kung mayroon ka ring "
      + "app. Kung maraming hiling ng passkey mula sa iyong network sa maikling oras, naka-off ang passkey button nang "
      + "ilang minuto; gumagana pa rin ang iyong password. Kung naka-off ang mga passkey sa web address na ito, walang "
      + "iniaalok na passkey ang sign-in page. "
      + "Kapag naka-on ang mga passkey at nakakagawa ang iyong browser ng passkey, nakakakita ng minsang mungkahi "
      + "sa browser na ito ang user na walang passkey pagkatapos mag-sign in gamit ang password (pagkatapos ng "
      + "anumang sapilitang pagpapalit ng password, maliban sa Owner na nakakakita na ng abiso para sa Owner) na "
      + "may <strong>Gumawa ng passkey</strong> at <strong>Hindi muna</strong>.",
    signingInPersistence:
      "Ligtas na naka-save sa browser mo ang sign in mo at nananatiling aktibo habang nagtatrabaho ka, "
      + "kahit mag-reload at kahit bukas ang app sa <strong>ilang tab</strong> nang sabay-sabay. "
      + "Pagkatapos ma-<strong>update</strong> ang app, maaaring hilingin sa iyong mag-sign in muli — "
      + "normal lang iyon.",
    // machine-drafted (#532) — pending native review.
    signingInMultiTabResync:
      "May sariling ligtas na session ang bawat bukid sa browser na ito, kaya hindi na pinapalitan ng mga "
      + "bukid na bukas sa magkakaibang <strong>tab</strong> ang session ng isa't isa. Naaalala ng tab ang "
      + "bukid nito kapag nag-reload. Ang tab na walang natatandaang bukid at makakakita ng ilang session "
      + "ay babalik pa rin sa pag-sign in sa halip na manghula. Piliin ang code ng bukid at mag-sign in. "
      + "Naaalala rin ng page ng pag-sign in ang mga code ng bukid na ginamit mo sa device na ito at "
      + "inaalok ang mga ito bilang isang pumipili, at ang link na ?farm= ay nag-pre-fill sa field. Ang "
      + "bawat natatandaang bukid ay maaaring alisin sa listahan gamit ang kontrol nitong Kalimutan. Sa "
      + "paggawa nito ay hindi binubura ang session ng alinmang ibang bukid o iba pang setting ng device.",
    // machine-drafted (#283) — pending native review.
    signingInFirstRun:
      "<strong>Unang pag-sign in sa isang bagong-bagong farm.</strong> Walang default na password. "
      + "Nagpapatakbo ang isang operator ng isang beses na setup command na naglilimbag ng pansamantalang "
      + "password at ang code ng bukid. Mag-sign in gamit ang dalawa at mapupunta ka sa isang screen ng "
      + "<strong>Itakda ang iyong password</strong> sa halip na ang normal na app. Wala pang gumagana "
      + "hangga't hindi ka pumipili ng sarili mong password doon. Iba ito sa karaniwang <em>Pagbabago ng "
      + "password</em>. Hangga't hindi pa naisasagawa ang hakbang na iyon sa setup, sinasabi ito sa iyo "
      + "kapag sinubukan mong mag-sign in at itinuturo ka sa kung sino ang nangangasiwa ng server, sa halip "
      + "na sabihing mali ang iyong mga detalye.",
    // #308/#356/#360 (machine-drafted, pending native review)
    signingInStepUp:
      "May mga aksyon sa <strong>Users</strong> screen na humihiling sa iyong kumpirmahing ikaw ito "
      + "mismo sa dialog: ang paggawa ng kahit anong user, ang pag-reset ng "
      + "password ng kahit sinong user, ang pagpapalit ng tungkulin ng kahit sinong user, ang pagpapalit ng email "
      + "sa pag-sign in, ang pag-disable ng user, ang muling pag-enable ng user, ang pag-reset ng two-factor "
      + "authentication ng user, ang pag-alis ng mga passkey ng user, ang pag-assign ng manggagawa sa "
      + "isang kawan, at ang pag-alis ng assignment ng manggagawa sa isang kawan. Kinukumpirma nito na ikaw "
      + "talaga bago magbigay o mag-alis ng access. Hindi muling hinihingi ito sa mga pagbabago ng display name. "
      + "Kung may passkey ka at magagamit ang mga passkey sa web address na ito, ipinapakita ng dialog ang \"Gamitin ang iyong passkey para kumpirmahin ang aksyong ito.\" sa itaas ng button ng aksyon (at inaalok ang <strong>Gumamit ng password at authenticator code</strong> kung may authenticator app ka rin). "
      + "Kapag naka-on ang two-factor authentication nang walang passkey, ang mga aksyong ito, ang <strong>Payagan</strong> "
      + "para sa isang connected app at ang <strong>Palitan ang password</strong> ay humihingi ng iyong password at isang <strong>Authenticator "
      + "code o recovery code</strong>. Isang beses lang gumagana ang bawat code, kaya para sa pangalawang aksyon "
      + "kaagad pagkatapos, hintayin ang susunod na code. "
      + "Kung wala sa dalawa, kasalukuyang password lang ang hinihingi; kung saan hindi magagamit ang passkey, ang user na passkey lang ang mayroon ay makakakita ng babala at naka-disable ang button ng aksyon. "
      + "Sa <strong>Account</strong> › <strong>Seguridad</strong>, pareho ang kumpirmasyong ginagamit ng <strong>I-set up</strong>, "
      + "<strong>Palitan ang authenticator app</strong>, <strong>Gumawa ulit</strong>, "
      + "<strong>I-off</strong>, <strong>Magdagdag ng passkey</strong> "
      + "at ng <strong>Alisin</strong> sa isang passkey.",
    signingInAppAddress:
      "<strong>Pagkonekta ng AI app.</strong> Para ikonekta ang isang compatible na AI app, idagdag ang Cluckwork "
      + "sa app gamit ang address na ito: <code>{{address}}</code>. Bubuksan ng app ang Cluckwork sa iyong "
      + "browser; mag-sign in kung hihingin. Tingnan ang hinihingi nito, ilagay ang <strong>Ang kasalukuyan mong "
      + "password</strong> at piliin ang <strong>Payagan</strong>. Walang client ID o secret na kokopyahin mula sa "
      + "Cluckwork, dahil kusang inaayos ng mga compatible na app ang sarili nilang sign-in. Hindi "
      + "makakakonekta ang app na humihingi ng client secret.",
    signingInAppClaude:
      "<strong>Claude</strong> (claude.ai at ang Claude desktop app). Pumunta sa <strong>Customize › "
      + "Connectors</strong>, piliin ang <strong>Add custom connector</strong>, i-paste ang address at piliin ang "
      + "<strong>Add</strong>. Sa Team o Enterprise plan, isang Owner ng Claude organization ang magdadagdag nito "
      + "sa <strong>Organization settings › Connectors</strong>, at pipiliin mo ang <strong>Connect</strong> dito "
      + "sa <strong>Customize › Connectors</strong>. Isang custom connector lang ang puwede sa Free plan. "
      + "Kumokonekta ang Claude mula sa mga server ng Anthropic, kaya dapat maabot ang address na ito mula sa internet.",
    signingInAppClaudeCode:
      "<strong>Claude Code.</strong> Patakbuhin ang <code>claude mcp add --transport http cluckwork "
      + "{{address}}</code>, saka patakbuhin ang <code>claude mcp login cluckwork</code>, o i-type ang "
      + "<code>/mcp</code> sa Claude Code, at mag-sign in sa browser na magbubukas. Tumatakbo ang Claude Code sa iyong computer, kaya sapat nang "
      + "maabot ang address mula roon.",
    signingInConnectApp:
      "<strong>Pagkonekta ng app.</strong> Puwedeng humiling ang isang panlabas na app, gaya ng AI assistant, na "
      + "kumilos bilang ikaw. Ipinapakita ng Cluckwork ang hinihingi nito mula sa <strong>Basahin ang datos ng "
      + "bukid</strong>, <strong>Itala ang araw-araw na tala</strong>, <strong>Isumite ang araw-araw na "
      + "tala</strong>, <strong>Itala ang gawain sa bukid</strong> at <strong>Itala ang mga gastos</strong>, na "
      + "may checkbox ang bawat isa. Alisin ang tsek sa ayaw mong ibigay, pati ang <strong>Basahin ang datos ng "
      + "bukid</strong>, saka piliin ang <strong>Payagan</strong> pagkatapos ilagay ang <strong>Ang kasalukuyan mong "
      + "password</strong>. Kapag walang may tsek, <strong>Kanselahin</strong> na lang ang natitira. Hindi ito "
      + "makakagawa ng higit sa sarili mong role: may markang <strong>Hindi pinapayagan ng role mo</strong> at "
      + "walang checkbox ang pahintulot na hindi magagamit ng role mo. Kapag kumonekta ulit ang app, may tsek ang "
      + "pinayagan mo dati at may markang <strong>Bago</strong> ang iba, at laging hihingin ang password mo. Hindi "
      + "inaalis sa naunang koneksyon ang pahintulot na inalisan mo ng tsek: para alisin ito, piliin ang "
      + "<strong>Idiskonekta</strong> sa <strong>Account</strong> › <strong>Mga nakakonektang app</strong>, saka "
      + "ikonekta ulit ang app. Ang app ang pumili ng "
      + "sarili nitong pangalan, kaya payagan lang ito kung kasisimula mo pa lang ikonekta ito. Nasa <strong>Mga "
      + "detalye</strong> ang mas mahabang paliwanag.",
    // #799 — control names match the connectedApps and nav catalogs (#688).
    signingInConnectedApps:
      "<strong>Mga nakakonektang app.</strong> Nasa <strong>Account</strong> ang bawat app na pinayagan mong "
      + "kumilos bilang ikaw, kasama ang kaya nito, kung kailan ito ikinonekta at huling ginamit. Hihinto ito sa "
      + "susunod nitong kahilingan, sa bawat koneksyong inaprubahan mo para dito, kapag pinindot mo ang "
      + "<strong>Idiskonekta</strong>; para magamit ulit, ikonekta itong muli gamit ang password mo. Saklaw ng kaya "
      + "nito ang lahat ng koneksyong iyon, kaya hindi ito lumiliit kapag ikinonekta mo ulit nang mas kaunti ang "
      + "pahintulot. May marka ang app na hindi nagamit sa loob ng 30 araw. Nakikita ng "
      + "Owner ang bawat app sa bukid sa <strong>Setup</strong> › <strong>Mga nakakonektang app</strong>, puwede "
      + "niyang i-filter ayon sa <strong>Tao</strong>, at puwede niyang idiskonekta ang alinman, na mas kaunti ang "
      + "nagagawa kaysa sa pag-disable sa tao. Kapag in-off ang <strong>Payagan ang mga nakakonektang app</strong> "
      + "sa itaas ng pahinang iyon, hihinto ang bawat app at bawat bagong koneksyon hanggang buksan itong muli ng "
      + "Owner; walang naididiskonekta.",
    signingInAppTools:
      "<strong>Ang kaya ng nakakonektang AI app.</strong> Ang kaya lang nito ay ang pinapayagan ng role mo at ng "
      + "mga pahintulot mo, nang sabay. Sa <strong>Basahin ang datos ng bukid</strong>, kayang basahin ng bawat "
      + "role ang mga kawan, stock, lote ng itlog at galaw nito, at araw-araw na tala "
      + "(<code>cluckwork_list_flocks</code>, <code>cluckwork_read_stock</code>, "
      + "<code>cluckwork_list_egg_lots</code>, <code>cluckwork_list_egg_lot_movements</code>, "
      + "<code>cluckwork_list_daily_entries</code>). Kayang basahin ng bawat role maliban sa "
      + "<strong>Read-only</strong> ang mga customer at sales order (<code>cluckwork_list_customers</code>, "
      + "<code>cluckwork_list_sales_orders</code>). Ang <strong>Admin</strong>, <strong>Manager</strong> at "
      + "<strong>Benta</strong> lang ang nakakakita ng utang at bayad (<code>cluckwork_list_order_payments</code>, "
      + "<code>cluckwork_list_customer_balances</code>). Sa <strong>Itala ang araw-araw na tala</strong>, kayang "
      + "itala ng <strong>Admin</strong>, <strong>Manager</strong> at <strong>Manggagawa</strong> ang isang araw "
      + "ng kawan (<code>cluckwork_record_daily_entry</code>). Sa <strong>Isumite ang araw-araw na tala</strong>, "
      + "kayang isumite ng parehong mga role ang draft, na naglalagay ng mga itlog nito sa stock "
      + "(<code>cluckwork_submit_daily_entry</code>). Sa <strong>Itala ang gawain sa bukid</strong>, kaya nilang "
      + "itala ang paggamit ng pakain, paggamit ng tubig at pagbili ng imbentaryo "
      + "(<code>cluckwork_record_feed_usage</code>, <code>cluckwork_record_water_usage</code>, "
      + "<code>cluckwork_record_inventory_purchase</code>). Sa <strong>Itala ang mga gastos</strong>, ang "
      + "<strong>Admin</strong> at <strong>Manager</strong> lang ang makakapagtala ng gastos "
      + "(<code>cluckwork_record_expense</code>). Ang manggagawang may naka-assign na kawan ay nakakakuha lang ng "
      + "mga kawang iyon.",
    signingInAppLimits:
      "<strong>Ang itinatala at nakikita ng AI app.</strong> Nagsisimula bilang <strong>Draft</strong> ang tala "
      + "mula sa app. Papasok sa stock ang mga itlog nito kapag binuksan ito ng isang tao sa <strong>Araw-araw na "
      + "Tala</strong> at pinindot ang <strong>Isumite ang araw</strong>, o kapag isinumite ito ng app na "
      + "pinayagang <strong>Isumite ang araw-araw na tala</strong>. Kapag itinala ulit ang parehong kawan at araw, "
      + "nagbabago ang draft. Walang draft ang paggamit ng pakain at tubig, pagbili at gastos: agad itong "
      + "bumibilang, gaya sa app. Sinasabi sa app kung saan itinatama ang bawat isa. Ginagamit ng "
      + "<strong>Admin</strong> o <strong>Manager</strong> ang <strong>Itama ang stock</strong> sa "
      + "<strong>Imbentaryo</strong> para sa pakain at pagbili, ang <strong>itama</strong> sa "
      + "<strong>Tubig</strong> o <strong>Mga Gastos</strong>, at ang <strong>i-adjust</strong> o "
      + "<strong>i-void</strong> sa <strong>History</strong> para sa naisumiteng tala. May idempotency key ang "
      + "bawat pagtatala, isang label na pinipili ng app, kaya walang nase-save nang dalawang beses kapag "
      + "ipinadala ito ulit sa loob ng 48 oras matapos magtagumpay. Tatakbo ulit ang mas lumang pagpapadala, kaya "
      + "tingnan muna ang tala. Hanggang 100 hilera lang ang nababasa ng app bawat beses. Hindi nito kailanman "
      + "nakikita ang free-text na note, paglalarawan, reference ng bayad, nakasulat na dahilan o contact details, "
      + "dahil puwedeng mag-type ang kahit sino ng utos para sa AI doon. Sine-save ang mga note at paglalarawang "
      + "ipinapadala nito, pero hindi kailanman ipinapakita pabalik dito.",
    signingInAppRefused:
      "<strong>Kapag tinanggihan ang AI app.</strong> Habang naka-off ang <strong>Payagan ang mga nakakonektang "
      + "app</strong>, natatanggap ng mga app ang <strong>Naka-off ang mga nakakonektang app</strong> at gagana ulit "
      + "kapag binuksan ito. Pagkatapos ng <strong>Idiskonekta</strong>, ng pagpapalit o pag-reset "
      + "ng password mo, o ng pagbabago ng email o role mo, mawawala ang app sa <strong>Mga nakakonektang "
      + "app</strong> at kailangan itong kumonekta ulit gamit ang password mo. Nakatago ang tool na hindi pinapayagan ng role mo. Para sa "
      + "pahintulot na hindi mo ibinigay, gaya ng <strong>Isumite ang araw-araw na tala</strong>, ikonekta ulit at "
      + "lagyan ito ng tsek; may marka itong <strong>Bago</strong>. Hinihingi ng Claude Code ang bawat pahintulot na iniaalok ng Cluckwork kapag kumonekta ulit ito, kaya hindi kailangang baguhin ang setup nito.",
    signingInCredentialEpoch:
      "Kapag ni-reset ng administrator ang password, maaaring agad ma-invalid ang kasalukuyan mong sign-in. Kung "
      + "makakita ka ng mensaheng nagbago ang iyong credentials, mag-sign in muli gamit ang kasalukuyan mong password.",
    interfaceLanguage:
      "<strong>Wika ng interface.</strong> Kahit sino ay puwedeng pumili ng wikang gagamitin sa interface "
      + "mula sa <strong>Account → Mga Kagustuhan</strong>. Ang mga pagpipilian ay English, Español at "
      + "Tagalog. Isang patuloy na trabaho ang pagsasalin. Naisalin na ngayon ang mga screen ng sign-in at "
      + "benta, ang mga error message, at ang <strong>Account → Mga Kagustuhan</strong> mismo. Isinasalin "
      + "pa nang screen by screen ang natitirang bahagi ng Account screen, kasama ang password section, at "
      + "ang natitirang app. Hangga't hindi pa naisasalin ang isang screen, ipinapakita ito sa English, "
      + "anuman ang wikang pinili mo.",

    dailyLoopHeading: "Ang pang-araw-araw na siklo",
    dailyLoopChain:
      "Ang lahat sa Cluckwork ay nakasalalay sa iisang chain: nagtatala ka ng <strong>araw-araw na "
      + "entry</strong> para sa bawat kawan (itlog ayon sa grado, nawala, namatay), <strong>isinusumite</strong> "
      + "mo ito, at ang pagsumite ay lumilikha ng may petsang <strong>lote ng itlog</strong> — iyon ang iyong "
      + "nabebentang <strong>stock</strong>. Ang isang <strong>order ng benta</strong> ay kumukuha mula sa "
      + "stock kapag kinumpirma mo ito, palaging ang pinakalumang itlog muna. Gayon din ang daloy ng feed sa "
      + "panig ng input: nagdadagdag ng feed sa stock ang mga pagbili, binabawasan ito ng araw-araw na "
      + "paggamit kada kawan.",
    dailyLoopSummary: "Magtala ng entry → isumite → lote ng itlog → stock → order → kumpirmahin.",

    rolesHeading: "Sino ang puwedeng gumawa ng ano",
    rolesWorkers:
      "Limang uri ng sign-in. Isinasagawa ng mga <strong>Manggagawa</strong> ang pang-araw-araw na siklo — "
      + "nagtatala at nagsusumite ng entry, tumatanggap ng feed, nagtatala ng paggamit ng feed at tubig, "
      + "gumagawa ng customer, humahawak ng order mula draft hanggang kumpirmasyon. Puwedeng "
      + "limitahan ang isang manggagawa sa <strong>mga naka-assign na kawan</strong>: kung walang "
      + "assignment, puwede siyang magtala para sa kahit anong kawan; ang unang assignment ang naglilimita "
      + "sa kanya sa mga nakalista lang. Hindi puwedeng gumawa ng kawan ang mga manggagawa — "
      + "administrasyon iyon ng May-ari/Manager.",
    rolesManagers:
      "Ginagawa ng mga <strong>Manager</strong> ang lahat ng ginagawa ng manggagawa, dagdag pa ang operational "
      + "na gawaing <strong>nag-a-undo o nagtatama</strong>: void, pagtatama ng stock at tubig, "
      + "paggawa ng kawan at mga pagbabago sa lifecycle ng kawan, pag-cull, ang mga katalogo ng "
      + "grado/produkto/item, gastos, report ng pera, audit log, at export.",
    rolesSalesReadOnly:
      "Hinahawakan ng mga sign-in na <strong>Benta</strong> ang customer, order, at <strong>bayad</strong> "
      + "— pero walang production capture at walang gastos. Nakikita ng mga sign-in na <strong>Read-"
      + "only</strong> ang stock, history, at report, at hindi puwedeng magbago ng anuman.",
    rolesAdmin:
      "Ginagawa ng <strong>Admin (may-ari)</strong> ang lahat ng ginagawa ng manager at siya lang ang "
      + "tungkuling namamahala sa Mga Setting ng Bukid, pagkakakilanlan ng bukid, at mga user: gumagawa "
      + "ng sign-in sa screen na <strong>Mga User</strong> "
      + "(email, password, opsyonal na pangalan, at tungkulin) at nag-a-assign ng manggagawa sa mga kawan. "
      + "Puwedeng baguhin sa ibang pagkakataon ang pangalan ng isang user mula sa aksyong "
      + "<strong>i-edit</strong> ng row, at nagtatakda ang aksyong <strong>password</strong> ng nakalimutang "
      + "password nang hindi kailangan ang luma. Ang aksyong <strong>tungkulin</strong> ay nag-a-promote o "
      + "nag-de-demote ng isang existing na user sa isa sa limang tungkulin — tinatanggihan ang pagtarget "
      + "sa sarili mong sign-in, at tinatanggihan ang pag-demote sa huling Admin (may-ari) ng account, para "
      + "hindi kailanman maiwan ang farm na walang pamamahala ng user. Hinihiling ng mga protektadong aksyon "
      + "sa user na kumpirmahin ng naka-sign-in na Admin (may-ari) na siya ito — gamit ang passkey kapag mayroon "
      + "siya at naka-on ang mga passkey sa web address na ito, password at code kapag naka-on ang two-factor "
      + "authentication, o kasalukuyang password lang kapag wala sa dalawa. Ang "
      + "pagbabago ng tungkulin ay nag-si-sign out sa apektadong sign-in kahit saan sa susunod nitong "
      + "request, gaya ng pag-reset ng password. Nakatago ang mga control na hindi mo puwedeng gamitin, at "
      + "tinatanggihan pa rin ito ng server. "
      + "Pumili ng row ng ibang user para makita ang <strong>password</strong>, <strong>palitan ang email</strong>, "
      + "<strong>mga kawan</strong>, <strong>i-reset ang two-factor</strong>, <strong>alisin ang mga passkey</strong>, at <strong>i-disable</strong> o <strong>i-enable</strong> sa panel sa "
      + "ilalim ng table.",
    // #356 (machine-drafted, pending native review)
    rolesDisableUser:
      "Ang <strong>pag-disable ng sign-in</strong> (Users screen, Admin/owner lang) ay agad na pumuputol ng "
      + "access — bawat bukas na session ng taong iyon ay natatapos sa susunod nitong request, gaya rin ng "
      + "pagbabago ng tungkulin o pag-reset ng password. Opsyonal ang dahilan, at kahit alin pa, napupunta "
      + "ito sa audit log. Ibinabalik ng <strong>Muling i-enable</strong> ang kanyang kakayahang mag-sign "
      + "in, pero hindi na buhayin pa ang mga session na natapos ng pag-disable — mag-si-sign in sila ulit "
      + "gamit ang kasalukuyan nilang password. Hindi mo puwedeng i-disable ang sarili mong sign-in, at "
      + "hindi mo puwedeng i-disable ang huling Admin (may-ari) ng account.",
    rolesResetTwoFactor:
      "Ang <strong>pag-reset ng two-factor authentication</strong> (Users screen, Admin/owner lang) ay inaalok "
      + "para sa user na naka-on ito, para makabalik ang taong nawalan ng authenticator app o mga recovery code. "
      + "Pinapahinto ng <strong>i-reset ang two-factor</strong> ang kanilang authenticator app at mga recovery "
      + "code, at ina-sign out sila sa lahat ng device at nakakonektang app. Mag-si-sign in sila ulit gamit lang "
      + "ang password, at puwede nilang i-set up ulit ang two-factor authentication. Hindi mo puwedeng i-reset "
      + "ang sa iyo.",
    rolesRemovePasskeys:
      "Ang <strong>pag-alis ng mga passkey ng user</strong> (Users screen, Admin/owner lang) ay inaalok para sa "
      + "user na mayroon nito. Inaalis ng <strong>alisin ang mga passkey</strong> ang lahat ng passkey na idinagdag "
      + "niya at ina-sign out siya sa lahat ng device at connected app. Mananatili ang kanyang authenticator app at "
      + "mga recovery code; hiwalay na aksyon ang pag-reset ng two-factor authentication. Hindi mo puwedeng alisin "
      + "dito ang sa iyo; gamitin ang Account › Seguridad.",
    rolesChangeEmail:
      "Maaaring agad palitan ng mga Owner ang <strong>email sa pag-sign in</strong> ng isang user sa Users "
      + "screen. Ang bagong address ang gagamitin sa susunod na pag-sign in, matatapos ang lahat ng bukas na "
      + "session, at walang ipinapadalang confirmation email. Kailangan ng isa pang aktibong Owner para palitan "
      + "ang sarili mong address.",
    ownPassword:
      "<strong>Ang sarili mong password.</strong> Kahit sino, sa kahit anong tungkulin, ay puwedeng "
      + "magpalit ng sariling password sa screen na <strong>Account</strong> sa pamamagitan ng pag-enter ng "
      + "kasalukuyan at bagong password (hindi bababa sa 12 karakter). Kung may passkey ka at magagamit ang mga "
      + "passkey sa web address na ito, kukumpirmahin ng <strong>Palitan ang password</strong> gamit ang iyong "
      + "passkey kapag nag-submit ka; kung may authenticator app ka rin, puwede kang lumipat gamit ang "
      + "<strong>Gumamit ng authenticator code</strong> (at bumalik gamit ang <strong>Gumamit ng passkey</strong>). "
      + "Kung authenticator app lang ang mayroon ka, hihingi ang form ng code; kung passkey lang ang mayroon ka "
      + "kung saan hindi magagamit ang mga passkey, magpapakita ng babala kung bakit at mananatiling naka-disable "
      + "ang <strong>Palitan ang password</strong>. Ang pagpapalit ng sarili mong password "
      + "ay nagpapanatiling naka-sign in sa device na ito gamit ang bagong credentials at nagpapatigil sa bawat "
      + "<em>ibang</em> bukas na session sa susunod nitong request. Kung admin ang magse-set ng password mo, "
      + "titigil ang lahat ng bukas mong session sa susunod nitong request.",

    dialogsHeading: "Pagdagdag at pagtatama",
    dialogsPopup:
      "Nangyayari ang pagdadagdag at pagtatama sa isang popup. Hanapin ang button na <strong>Bago …</strong> "
      + "sa tabi ng titulo ng screen — bagong grado, produkto, customer, kawan, item, user, order. Ang link "
      + "na <strong>i-edit</strong> o <strong>tama</strong> ng bawat row ay nagbubukas ng parehong popup na "
      + "may punan na ang mga value ng row na iyon.",
    dialogsDrillDowns:
      "Gayon din ang mga drill-down. Buksan ang talaan ng <strong>ibon</strong> ng isang kawan para "
      + "magtala ng cull, ang isang item sa imbentaryo para magtala ng pagbili, paggamit ng feed, o "
      + "pagtatama ng stock, ang isang order para <strong>magtala ng bayad</strong>, o ang <strong>mga "
      + "kawan</strong> ng isang manggagawa para pamahalaan ang access niya — nananatili sa lugar nito ang "
      + "talaan at ang form na ang lalapit sa iyo.",
    dialogsCancel:
      "Ang <strong>Kanselahin</strong>, Escape, o pag-click sa labas ay nagsasara ng popup, walang "
      + "itinatala, at binubura ang na-type mo — kapag binuksan mong muli, blangko na ang form. Kung "
      + "nabigo ang pag-save, mananatiling bukas ang popup na kasama ang mga value at ang dahilan mo, "
      + "para maayos mo ito at subukan ulit — ligtas ang muling pagsubok, hindi ito kailanman nagtatala "
      + "ng parehong bagay nang dalawang beses.",
    dialogsModal:
      "Habang bukas ang popup, <strong>naghihintay</strong> ang page sa likod nito: ang mga click, ang Tab "
      + "key at ang screen reader ay nananatili sa loob ng form, kaya walang nababago sa likod nang hindi "
      + "sinasadya, at isinasara ng Escape ang popup na pinagtatrabahuhan mo.",
    dialogsInlineForms:
      "Ang mga screen na ang buong trabaho ay pagtatala ay pinapanatili ang form sa page mismo: "
      + "<strong>Araw-araw na Tala</strong>, <strong>Tubig</strong>, pagtatala ng gastos, at pagdagdag ng "
      + "linya sa isang draft na order. Ang mga ito ang ginagamit mo araw-araw — walang dagdag na click.",
    dialogsSteppers:
      "Ang mga bilang na buong numero — bilang ng itlog, bilang ng ibon, dami ng benta, itlog bawat unit — "
      + "ay may <strong>−</strong> at <strong>+</strong> na button na kasya sa hinlalaki: i-tap para sa isa, "
      + "<strong>pindutin nang matagal</strong> para bumilis. Ang dami ng isang linya ng benta ay hindi "
      + "bababa sa 1 at palaging <strong>buong numero</strong>, gamit man ang button o tina-type. Ang mga "
      + "desimal ay para sa presyo, na tina-type.",
    dialogsConfirm:
      "<strong>Nagtatanong muna ang mga aksyong hindi na maaaring i-undo.</strong> Ang pagsumite ng isang "
      + "araw, pagkumpirma o pagkansela ng order, pag-ubos o pag-archive ng kawan — sinasabi ng bawat isa "
      + "kung ano ang malapit nang mangyari at naghihintay. Nagsisimula ang keyboard sa "
      + "<strong>Kanselahin</strong>, para hindi tuluyang tumuloy ang pagpindot ng Enter dahil sa ugali. "
      + "Ang <strong>pulang</strong> button ay nangangahulugang ini-undo o inaalis ng aksyon ang isang "
      + "bagay: pag-void, pagkansela ng draft, pag-ubos, pag-archive. Ang pagsumite ng isang araw at "
      + "pagkumpirma ng order ay hindi rin puwedeng i-undo, pero ito ang normal na paraan sa buong linggo.",
    dialogsVoidReason:
      "<strong>Kailangan ng dahilan ang mga void.</strong> Ang pag-void ng isang araw-araw na entry, isang "
      + "bayad, o isang nakumpirmang order ay nagtatanong sa parehong paraan pero humihiling muna ng "
      + "nakasulat na dahilan — naitatala ito kasama ang void at ipinapakita saanman lumabas ang rekord na "
      + "iyon pagkatapos, kaya isulat kung ano talaga ang nangyari. Iwanan itong blangko at sasabihin agad "
      + "ito ng popup, pinapanatili ang anumang na-type mo na.",

    dailyEntryHeading: "Araw-araw na Tala",
    dailyEntryDefaultFlock:
      "Bumubukas ang screen sa kawan na huli mong tinalaan — magkatulad ang memoryang ito ng Daily entry "
      + "at Tubig, bawat bukid, sa device na ito. Kapag walang naaalala, bumubukas ito sa unang aktibong "
      + "kawan; pinipili lang bilang default ang depleted kapag walang aktibong kawan ang bukid — nasa "
      + "picker pa rin ang mga ito sa alinmang kaso.",
    dailyEntryPanes:
      "Piliin ang kawan at petsa sa itaas, pagkatapos ay magtrabaho sa dalawang panel nang magkatabi: "
      + "<strong>1 Bilang ng itlog</strong> (kabuuan, basag, marumi, tinapon, namatay) at <strong>2 "
      + "Pag-grade</strong>. Ang mga bilang ay lumilikha ng isang <strong>naibibentang</strong> figure, at "
      + "iyon ang numerong dapat abutin ng mga grado. Puwedeng iwan itong bahagya o hindi man simulan para "
      + "sa isang draft — para sa Isumite, kailangan itong eksakto.",
    dailyEntryGradingDown:
      "<strong>Bumababa</strong> ang bilang sa pag-grade. Sa tabi ng mga grado ay makikita kung ilang "
      + "naibibentang itlog pa ang kailangan mong ilagay. Nagiging berde ito sa sandaling tumugma ang araw, "
      + "at pula kung lumagpas ka. Ang paglagpas ay humaharang sa pag-save ng draft at sa Isumite. "
      + "Naka-harang ang Isumite hangga't ang bilang na iyon ay mas mataas o mas mababa sa zero. Puwedeng "
      + "bahagyang na-grade ang draft, o hindi man na-grade.",
    dailyEntryButtons:
      "May mga button na <strong>−</strong> at <strong>+</strong> ang bawat bilang. I-tap para sa isa, o "
      + "<strong>i-hold</strong>. Bumibilis ito habang tumatagal, kaya ilang daang itlog ay tumatagal lang "
      + "ng isang segundo. Hindi humihinto ang <strong>+</strong> ng isang grado sa kasalukuyang kabuuan ng "
      + "araw. Bilangin muna ang mga grado at aabot ang kabuuan para tumugma. Tumataas lang ito, hindi "
      + "kailanman bumababa, kaya ang pagbawas sa kabuuan sa hakbang 1 ay hindi kailanman itutulak pababa "
      + "ang isang grado. Ang mga bukid na nagbibilang bawat tray ay maaaring gawing isang buong pack unit "
      + "ang bilang ng bawat tap sa halip na isang itlog. Nasa <strong>Settings</strong> ang default ng "
      + "bukid, at maaaring pumili ang bawat tao ng kanilang sarili sa kanilang <strong>Account</strong> "
      + "screen. Kapag may pack unit na ginagamit, ipinapakita mismo ito ng mga button (<strong>−30 / "
      + "+30</strong>), at may tala sa itaas ng mga pane na nagsasabi ng yunit. Ang pag-type ay naglalagay "
      + "pa rin ng eksaktong numero.",
    dailyEntryPutAllIn:
      "Karamihan sa mga araw ay natatapos sa parehong paraan — isang grado na lang ang kumukuha ng "
      + "natitira. Ginagawa ito sa isang galaw ng <strong>Ilagay lahat sa…</strong> sa tabi ng natitirang "
      + "bilang: i-drag ito papunta sa isang grado, o i-tap ito at pumili ng isa.",
    dailyEntrySaveBar:
      "Nananatili ang dalawang save button sa isang bar sa ibaba ng screen habang nag-scroll ka. Sa "
      + "telepono, ipinapakita rin ng bar na iyon ang naibibentang bilang at kung ilan pa ang natitira, "
      + "para hindi ka kailanman mawalan ng tingin kung tumutugma ang araw.",
    dailyEntrySaveSubmit:
      "Pinapanatiling editable ang araw ng <strong>I-save ang draft</strong>. Ginagawa itong opisyal ng "
      + "<strong>Isumite</strong>: nililikha nito ang mga lote ng itlog ng araw at itinatala ang namatay sa "
      + "talaan ng ibon ng kawan. Hindi na ito puwedeng i-edit ng manggagawa — puwede itong i-adjust o "
      + "i-void ng admin (tingnan ang \"Pagtatama ng mga Pagkakamali\").",
    dailyEntryLocking:
      "<strong>Awtomatikong naka-lock ang mga naisumiteng entry pagkalipas ng 7 araw</strong>. Ang pagiging "
      + "naka-lock ay nangangahulugan lang na lumipas na ang correction window para sa mga karaniwang ayos "
      + "— gumagana pa rin ang pag-adjust/void ng admin sa mga naka-lock na entry.",
    dailyEntryToday:
      "Ang ibig sabihin ng \"Ngayon\" ay <strong>ang ngayon ng bukid mo</strong>, hindi ang oras sa ibang "
      + "bahagi ng mundo. Puwede kang magtala ng kahit anong araw hanggang at kasama ito; tatanggihan ang "
      + "isang araw na hindi pa nangyayari sa bukid — dito at sa lahat ng lugar na naglalagay ka ng petsa: "
      + "paggamit ng feed at tubig, pagbili ng feed at pagtatama ng stock, gastos, order, bayad, at petsa ng "
      + "paglagay ng kawan. Ang parehong petsa ang nagdedesisyon kung kailan lumalabas ang itlog sa isang "
      + "withdrawal period, kung anong itlog ang puwedeng kunin ng isang benta, ang araw ng pag-ubos o "
      + "pag-archive ng isang kawan, at ang range na binubuksan ng mga report — para walang hindi "
      + "magkatugmang araw.",
    dailyEntryOnePerDay:
      "Isang entry kada kawan kada araw. Ang muling pagbukas ng isang araw na may draft ay nagloload nito "
      + "para sa pag-edit at nagpapakita ng badge na <strong>Ina-edit ang draft</strong> sa tabi ng titulo, "
      + "para hindi kailanman kamukha ng pagsisimula mula sa wala ang pagbabalik sa na-save na trabaho. "
      + "Kung nabigo ang prefill, naka-block ang pag-save hanggang magtagumpay ito, para hindi kailanman "
      + "ma-overwrite nang tahimik ang isang existing na draft.",
    dailyEntryDepletedBackfill:
      "Tumatanggap ang mga naubos na kawan ng backfilled na entry hanggang sa petsa ng pag-ubos nila; "
      + "walang tinatanggap ang mga naka-archive na kawan.",

    flocksHeading: "Mga Kawan at Ibon",
    flocksCurrentBirds:
      "Ang <strong>kasalukuyang ibon</strong> ng isang kawan = ang paunang bilang nito bawas ang lahat sa "
      + "<strong>talaan ng ibon</strong> nito: namatay (awtomatikong idinaragdag kapag naisumite ang mga "
      + "entry), <strong>cull</strong> (sadyang inalis na ibon — naibenta, pinatay, ibinigay), at manual na "
      + "<strong>adjustment</strong> (pagtatama ng bilang, sa kahit anong direksyon).",
    flocksLifecycle:
      "Lifecycle: <strong>Aktibo</strong> (normal) → <strong>Naubos</strong> (wala nang ibon; nananatili "
      + "ang history, pinapayagan ang backfill) → <strong>Naka-archive</strong> (nakatago mula sa "
      + "pang-araw-araw na trabaho). Humihingi ng kumpirmasyon ang pag-ubos at pag-archive; parehong "
      + "puwedeng i-reverse gamit ang <strong>Reactivate</strong>.",
    flocksEditing:
      "Sinusuri ng pag-edit ng kawan (<strong>i-edit</strong> sa row o sa record inspector) kung may "
      + "kasabay na pagbabago. Kung naunang nag-save ang iba, tinatanggihan ang pag-save at nire-reload ng "
      + "form ang kanilang mga value para mai-apply mo ulit ang iyong mga pagbabago.",
    flocksPermissions:
      "Gumagawa ng kawan ang May-ari at Manager. Kahit sino ay puwedeng tumingin sa mga kawan na "
      + "pinapayagan niyang makita at sa kanilang talaan ng ibon. Ang pag-edit ng kawan, mga "
      + "pagbabago sa lifecycle, at pagtatala ng cull/adjustment ay para sa admin lang.",

    gradesHeading: "Mga Grado ng Itlog",
    gradesBuckets:
      "Ang mga grado ang mga grading bucket ng bukid mo — sukat (Malaki…), kalidad (Basag…), o custom. "
      + "Ang mga grado lang na <strong>nabebenta</strong> ang lumalabas sa pagtatala ng entry at sa mga "
      + "order; ang mga hindi nabebentang bucket ay para sa bookkeeping.",
    gradesDeactivating:
      "Hindi kailanman binubura ang mga grado. Ang <strong>Pag-deactivate</strong> ay nag-aalis ng isang "
      + "grado sa pagtatala at sa mga picker ng order: patuloy na binibilang ang stock nito at puwede pa "
      + "ring kumpirmahin ang mga linya ng order na naidagdag na noon, pero hindi na ito puwedeng ilagay sa "
      + "<em>bagong</em> linya ng order — i-reactivate ang grado para ibenta ang natitirang stock. Patuloy "
      + "na ipinapakita ng history ang pangalan nito.",
    gradesLowStockFloor:
      "Ang isang grado ay maaaring magkaroon ng <strong>Pinakamababang stock (mga itlog)</strong> — ang "
      + "punto kung saan nagsisimulang magbabala ang Stock at ang Dashboard na nauubos na ang grado. "
      + "Iwanang blangko kung ayaw ng babala. Ang Owner lamang ang nagtatakda o nag-aalis nito; nakikita "
      + "ito ng iba sa talahanayan at sa record inspector.",
    gradesAdminOnly: "Configuration ang katalogo ng grado — ang pamamahala nito ay para sa admin lang.",

    productsHeading: "Mga Produkto (admin)",
    productsWhatYouSell:
      "Ang mga produkto ang ibinebenta mo — \"Malalaking Itlog kada dosena\", \"Halong karton\". Ang "
      + "bawat produktong itlog ay tumuturo sa isang grado ng itlog (doon nanggagaling ang stock nito) at "
      + "may dalang selling unit at opsyonal na default na presyo. Mga produktong itlog lang ang mayroon "
      + "sa ngayon.",
    productsPackedUnits:
      "Ang <strong>mga packed unit</strong> ang nagtatakda kung ilang itlog ang laman ng bawat unit — "
      + "puwedeng 12, 18, o 30 ang karton mo. Ang pagbabago ng isang unit ay nakakaapekto lang sa mga "
      + "hinaharap na benta; pinapanatili ng mga lumang order ang bilang na ibinenta sa kanila.",

    stockHeading: "Stock",
    stockLots:
      "Ang bawat grado ay lumalawak sa <strong>mga lote</strong> nito (isa kada naisumiteng araw), at ang "
      + "bawat lote naman ay lumalawak sa <strong>talaan ng galaw</strong> nito — isang malinaw na linya "
      + "para sa bawat production, benta, pagtatama, o void. Palaging katumbas ng balanseng ipinapakita ang "
      + "tumatakbong kabuuan; walang nagbabago sa stock nang hindi nag-iiwan ng linya. Ipinapakita ng "
      + "listahan ng lote ang pinakabagong 50 sa bawat pagkakataon — paliitin ito gamit ang mga petsang "
      + "<strong>Mula/Hanggang</strong> para maabot ang mas lumang lote, o magpatuloy sa pag-load pa.",
    stockRestricted:
      "Ang stock ay ang kabuuan ng mga lote ng itlog mo kada grado. Ang column na "
      + "<strong>restricted</strong> ay nakalaan para sa mga withholding period ng gamot — darating ang "
      + "feature na iyon kasama ng medication tracking. <strong>Wala pang minamarkahang restricted na "
      + "itlog, kaya hindi ipinapatupad ng system ang mga withdrawal time sa ngayon</strong> — pamahalaan "
      + "ang mga withholding period sa labas ng Cluckwork sa ngayon.",
    stockLowStockFloor:
      "Ang gradong bumaba na ang available na itlog sa <strong>Pinakamababang stock</strong> nito ay "
      + "minamarkahan dito at sa Dashboard: binibilang sila ng banda sa itaas ng board, at may tag na "
      + "<strong>Mababa sa stock</strong> ang bawat grado kasama ang kulang nito. Hindi kasama ang mga "
      + "itlog na may restriksyon dahil hindi pa ito maibebenta. Ang pinakamababang stock ay itinatakda "
      + "bawat grado sa Mga Grado ng Itlog.",
    stockFifo: "Palaging kinukuha muna ng pagbebenta ang mga pinakalumang lote, para natural na umiikot ang stock.",
    stockWriteOff:
      "Ang nawalang stock — nabasag, nasira, itlog na nagamit sa bahay — ay itinatala gamit ang "
      + "<strong>i-write off</strong> sa lote (Owner/Manager, kailangan ng dahilan). Binabawasan nito ang "
      + "available ng lote nang hindi ginagalaw ang mga bilang ng produksyon ng araw; maaari ring magbalik ng "
      + "itlog ang recount, hanggang sa dating na-write off. Kung sinasabi ng recount na mali ang "
      + "<em>pangingitlog</em> ng araw, ayusin na lang ang araw-araw na entry.",

    inventoryHeading: "Feed at Imbentaryo",
    inventoryItems:
      "Tinutukoy ng <strong>mga item</strong> kung ano ang tinatrack mo (feed, supplement…) at ang unit na "
      + "sinusukat dito. Naka-lock ang unit sa sandaling natanggap na ang stock — dapat manatiling ang ibig "
      + "sabihin ng mga nakatalang dami ang dating ibig sabihin nito. "
      + "Sa telepono, dalawang linya bawat item — pangalan at available sa itaas, tapos kategorya, halaga "
      + "at <strong>Hindi Aktibo</strong> — at kapag na-tap ang isa, bubukas ang detalye nito na may "
      + "<strong>i-edit</strong>, <strong>i-deactivate</strong> at <strong>buksan</strong>.",
    inventoryPurchaseUsage:
      "Ang <strong>Itala ang pagbili</strong> ay nagtatala ng natanggap na stock bilang isang may petsang "
      + "lote na may kasamang gastos. Ang pagpapakain sa kawan ay itinatala sa <strong>pahina ng "
      + "Pakain</strong> — ang panel ng isang item na maipapakain ay direktang naka-link doon nang "
      + "paunang napili ang item.",
    inventoryLedger:
      "Napupunta ang bawat pagbabago sa <strong>talaan ng galaw</strong> ng item — pagbili, paggamit, "
      + "pagtatama. Hindi kailanman ine-edit o binubura ang mga row ng talaan.",
    inventoryCorrections:
      "Inaayos ang mga typo at pagkasira gamit ang <strong>mga pagtatama</strong>: isang <em>Adjustment</em> "
      + "(kahit anong direksyon) o isang <em>Discard</em> (write-off) laban sa isang tiyak na lote, laging "
      + "may dahilan. Nananatiling nakikita ang orihinal na row at ang pagtatama.",
    inventoryPermissions:
      "Bukas sa lahat ang pagtatala ng pagbili at paggamit; ang katalogo ng item at mga pagtatama ng "
      + "stock ay para sa admin lang.",

    feedRationPreview: "Ipinapakita ng Suriin ang pakain ang Kasalukuyang stock, Gagamitin, at Matitirang stock bago itala ang pakain. Magbabago lamang ang stock kapag matagumpay na naitala.",
    feedHeading: "Pakain",
    feedRecording:
      "Ang <strong>Itala ang pakain</strong> ay nagtatala kung ano ang kinain ng kawan sa isang araw: "
      + "piliin ang kawan, ang item (makikita ang kasalukuyang stock sa mismong picker), ang dami, at ang "
      + "petsa. Ang stock ay kinukuha muna mula sa pinakalumang mga binili — mga lote lang na umiiral "
      + "noong petsang iyon — at ang tantiyang gastos ay mula sa mga aktwal na lote na nagamit. Nakalista "
      + "sa history ng pahina ang bawat pagpapakain kasama ang tantiyang gastos nito. Sa telepono, "
      + "pindutin ang Itala ang pakain para buksan ang form at pindutin ang row para makita ang item, gastos, at tala.",
    feedCorrecting:
      "Ang mga tala ng pakain ay <strong>hindi kailanman ine-edit</strong>: nasa ledger na ang stock na "
      + "kinuha nila, kaya ang maling entry ay itinutuwid sa pamamagitan ng <strong>adjustment</strong> sa "
      + "Inventory sa apektadong lote (may dahilan), na nananatiling nakikita katabi ng orihinal.",
    feedDailyEntry:
      "Ipinapakita ng pahina ng <strong>Daily Entry</strong> ang pakain at tubig ng napiling kawan at araw "
      + "sa isang sulyap, na may link dito. Ang tala ng pakain o tubig na ginawa habang umiiral na ang "
      + "entry ng araw na iyon ay naaalala rin ang entry na iyon — ang mga ginawa bago nito ay sadyang "
      + "hindi naka-link; ang araw mismo ang nag-uugnay sa kanila.",
    waterModes: "Piliin ang Direktang dami upang ilagay ang dami, o Mga pagbasa ng metro upang ilagay ang una at huling pagbasa. Ipinapakita ng Suriin ang pagbasa ang Resulta bago itala.",
    waterHeading: "Tubig",
    waterRecording:
      "Itala kung ano ang ininom ng bawat kawan kada araw: alinman sa direktang dami (litro o galon) o "
      + "<strong>mga reading ng metro</strong> — ang dami ay ang pagkakaiba ng metro (katapusan − simula). "
      + "Sa telepono, pindutin ang Itala ang tubig para buksan ang form at ang row para makita ang "
      + "pinagmulan, pagbasa, tala, at pagtatama.",
    waterCorrecting:
      "Walang stock sa likod ng mga rekord ng tubig, kaya inaayos ang mga pagkakamali sa pamamagitan ng "
      + "<strong>direktang pagtatama sa rekord</strong> (ang button na \"itama\", para sa admin lang) — "
      + "walang compensating entry. Naka-fix ang kawan at petsa: kung mali ang napili, itala ito ulit sa "
      + "tamang isa.",
    waterLifecycle:
      "Parehong panuntunan ng lifecycle gaya ng lahat ng lugar: tumatanggap ang mga naubos na kawan ng "
      + "backfill hanggang sa petsa ng pag-ubos nila, walang tinatanggap ang mga naka-archive.",

    salesHeading: "Mga Customer at Benta",
    salesCustomerEdit:
      "Puwedeng i-edit anumang oras ang detalye ng customer (pangalan, telepono, email, address, tala) "
      + "mula sa Customers page.",
    salesCustomerLink:
      "Ang pangalan ng customer sa Customers page at sa dashboard ay isang link papunta sa Sales, "
      + "naka-filter sa mga order ng customer na iyon.",
    salesDrafts:
      "Nagsisimula ang mga order bilang <strong>draft</strong>. Magdagdag ng linya sa pamamagitan ng "
      + "pagpili ng <strong>produkto</strong>, isang packed unit (dosena, karton, …), isang buong bilang na "
      + "dami, at isang presyo kada unit, na naka-prefill mula sa default ng produkto na kinonbert sa "
      + "unit sa <strong>Bawat</strong> (ang itlog na $0.45 ay $13.50 bawat tray) at pinapayagan ang "
      + "decimal. I-edit nang malaya, o <strong>kanselahin</strong>, na nagpapanatili sa draft bilang "
      + "read-only. Ang dami ay bilang ng <strong>mga unit, hindi mga itlog</strong>. Nakasaad sa field ang "
      + "unit at ipinapakita nito ang kabuuang itlog habang nagta-type, kaya ang 2 tray ay 60 itlog, hindi "
      + "60 tray. Naaalala ng bawat linya kung ilang itlog ang laman ng unit nito noong idinagdag ito, kaya "
      + "hindi kailanman binabago ng muling pagtukoy sa isang karton ang mga lumang order. Kung naglo-load "
      + "pa ang order, mananatiling sarado ang panel kapag pinili ang <strong>isara</strong>, at ang "
      + "<strong>buksan</strong> ang magpapakita nito muli. Kapag na-refresh ang order, matatapos ang "
      + "pag-edit kung hindi na draft ang order o wala na ang linya. Susunod sa bagong datos ang mga field "
      + "na hindi mo binago. Mananatili ang mga hindi pa nai-save at hindi muna magagamit ang i-save kung "
      + "nagbago ang dami o presyong natanggap. Piliin ang <strong>i-load muli ang linya</strong> upang "
      + "palitan ang parehong field ng pinakahuling natanggap na halaga. Hindi nito nakikita ang mga "
      + "pagbabagong ginawa matapos ang huling pagkuha ng datos. "
      + "Sa telepono, dalawang linya bawat order ang listahan — petsa, kustomer at kabuuan sa itaas, "
      + "tapos katayuan, nakabinbin, bawas at reference — at kapag na-tap ang isa, bubukas ang detalye "
      + "nito na may <strong>Kasaysayan ng audit</strong> at <strong>buksan</strong>. Magkasama sa isang "
      + "<strong>Mga filter</strong> na dialog ang Katayuan, Kustomer at <strong>May nakabinbin "
      + "lang</strong>, na bubukas mula sa mga chip sa itaas ng listahan.",
    salesListPrice:
      "Ipinapakita rin ng bawat linya ang <strong>Presyo sa listahan</strong> nito, ang presyo ng "
      + "produkto noong idinagdag ang linya, katabi ng <strong>Diskwento</strong> na kinalkula mula rito. "
      + "Ang Diskwentong iyon ay isang halaga at porsyento kapag naibenta ang linya sa mas mababa sa "
      + "listahan, <strong>Higit sa presyo sa listahan</strong> kapag naibenta nang mas mataas, at \"Walang "
      + "presyo sa listahan\" kapag walang maikukumpara. Ang linyang nakuha bago pa nagsimulang magtala ng "
      + "presyo sa listahan ang sakahan ay nagsasabing \"Hindi naitala ang presyo sa listahan\", kaya "
      + "walang makapagsasabi kung may diskwento ito. Ang linyang naibenta sa mas mababa sa listahan ay "
      + "minamarkahan sa tatlong paraan, para manatiling nababasa kahit sa greyscale na print. May tag "
      + "itong <strong>Mas mababa sa lista</strong> katabi ng produkto, may guhit sa Presyo sa listahan "
      + "nito, at may kulay ang hilera. Ang <strong>Diskwento</strong> ng order ay itinototal mismo sa "
      + "itaas ng total ng order, bilang halaga at porsyento ng presyo sa listahan. Kapag may bahagi ng "
      + "order na walang presyo sa listahan, sinasabi ito ng total kaysa magpanggap na sakop ito. Ang "
      + "listahan ng mga order ay may parehong bilang sa sariling kolum na <strong>Diskwento</strong> nito, "
      + "kaya makikita ang order na may diskwento nang hindi ito binubuksan, at ang order na ang lahat ng "
      + "linya ay nakuha bago pa naitala ang mga presyo sa listahan ay nakikitang \"Hindi naitala ang "
      + "presyo sa listahan\" doon, hindi kailanman zero.",
    salesDiscountCeiling:
      "Maaaring limitahan ng bukid mo kung gaano kalaking diskwento ang maibibigay mo. Kapag ganoon, "
      + "sinasabi ito ng screen ng Benta at ang linyang lampas sa limitasyon ay may tatak na "
      + "<strong>Higit sa pinakamataas</strong>, na naka-disable ang <strong>Kumpirmahin ang "
      + "order</strong> hanggang mabago ang presyo ng linya. Nananatiling draft ang order — walang "
      + "pinipilahan at walang inaabisuhan, kaya humingi sa isang Owner o Manager, na maaaring "
      + "kumpirmahin ito nang walang binabago. Hindi kailanman nililimitahan ang mga Owner at Manager. "
      + "Owner lang ang nagtatakda ng limitasyon sa Mga setting ng bukid bilang <strong>Pinakamataas na "
      + "diskwento</strong>.",
    salesCommitment: "Ipinapakita ng Mga itlog para sa order ang bilang ng itlog sa order, kasama ang pagbabago sa dami na hindi pa nai-save. Naglalaan lang ng stock kapag matagumpay ang Kumpirmahin ang order.",
    salesConfirming:
      "Ang <strong>Pagkumpirma</strong> ng isang order ay naglalaan ng aktwal na stock — pinakalumang lote "
      + "muna — at ito ang sandali kung saan lumilipat ang inventory.",
    salesVoiding:
      "Ang isang maling kumpirmasyon ay ina-undo gamit ang <strong>Void</strong> (admin lang, kailangan ng "
      + "dahilan): bumabalik ang mga itlog sa eksaktong lote na pinagmulan nila, at mananatiling nakalista "
      + "bilang Na-void ang order. Ang pag-void ay para sa mga pagkakamali, hindi para sa mga pagsauli ng "
      + "naihatid na paninda. (Ang mga order na nakumpirma bago pa magkaroon ng lot-level allocation "
      + "tracking ay hindi puwedeng i-void nang mag-isa — magtanong sa administrator mo.)",
    salesPayments:
      "Bukas ang <strong>Mga Bayad</strong> sa Benta, Manager at admin, at admin o manager lang ang "
      + "makakapag-void ng isa. Ipinapakita ng panel ng isang nakumpirmang order ang settlement history "
      + "nito. Magtala doon ng mga bahagyang bayad, na ang bawat isa ay may petsa, halaga, paraan at "
      + "opsyonal na reference, hanggang umabot sa zero ang nakabinbin na halaga. Tinatanggihan ang "
      + "overpayment. Ang isang maling bayad ay <strong>ina-void</strong>, na kailangan ng dahilan, at "
      + "tumataas muli ang nakabinbin na halaga. Ang isang order na may bayad ay hindi puwedeng i-void "
      + "hangga't hindi na-void ang mga bayad nito. Ipinapakita ng Customers page ang nakabinbin na balanse "
      + "ng bawat customer. May kolum na <strong>Nakabinbin</strong> kada order ang listahan ng mga order, "
      + "kasama ang kahon na <strong>May nakabinbin lang</strong> na pinapaliit ang buong listahan, hindi "
      + "lang ang mga hilerang nasa screen, sa mga order na may utang pa. "
      + "Sa telepono, dalawang linya bawat bayad ang kasaysayan ng pagbabayad, at kapag na-tap ang isa, "
      + "bubukas ang detalye nito kung saan makikita ng admin ang <strong>i-void</strong>.",

    reportsHeading: "Mga Report",
    reportsProduction:
      "Bukas sa lahat ang <strong>Produksyon</strong> na tab. Pumili ng date range para makita ang itlog kada "
      + "araw, nawala, naibibenta, may depekto, namatay, at <strong>hen-day %</strong>, may kasamang period "
      + "total at breakdown kada grado. Hindi binibilang ang draft at na-void na entry. Ang hen-day % ay "
      + "itlog na nakolekta ÷ hen-days × 100, at hinahati ito sa hen-days ng <strong>mga kawang may tala sa "
      + "araw na iyon</strong>. Ang kawang walang isinumite ay walang naprodyus na itlog na nakikita ng "
      + "report na ito, kaya ang pagbilang sa mga ibon nito ay mag-uulat ng rate na walang basehan. Ang "
      + "column na <strong>Hen-days</strong> ay lahat ng ibong buhay, may tala man o wala, kaya ang agwat "
      + "sa pagitan ng dalawa ay ang nawawala. Ang araw na walang nagtala ay nagpapakita ng gitling sa "
      + "halip na 0%. Minamarkahan ang bilang na lampas sa 100%: isang itlog lang bawat araw ang "
      + "inilalagay ng inahin, kaya ang mas maraming itlog kaysa sa hen-days na may tala ay "
      + "nangangahulugang hindi magkatugma ang entry at ang talaan ng ibon, at kailangang suriin ang "
      + "bilang ng ibon ng kawang iyon. Hinahati ng mga <strong>Maibebenta %</strong> at <strong>Nasira "
      + "%</strong> na tile ang mga itlog ng panahon sa stock at lugi, batay sa saleable setting ng mga "
      + "gradong Basag at Marumi, at 100 ang kabuuan ng dalawa. Ang talahanayan na <strong>Ayon sa kawan</strong> "
      + "ay nagbibigay ng parehong panahon kada kawan: isang row bawat kawang nag-file sa range, may itlog, "
      + "<strong>Nasira</strong>, <strong>Maibebenta</strong>, namatay, <strong>May tala</strong>, <strong>Itlog "
      + "na binilang</strong> at <strong>Hen-day %</strong> — at ang mga row ay sumasama sa period total. "
      + "Sinusunod ng rate ng bawat kawan ang parehong rules: mga hen-day na may tala lang, ang sarili "
      + "nitong itlog ang numerator. Ang kawang walang naitalang exposure ay nagpapakita ng gitling, "
      + "hindi kailanman 0. Kapag higit sa sampung kawan, nagsisimula ang talahanayan sa sampung "
      + "pinakamaraming itlog, at inilalantad ng button na <strong>Ipakita lahat (N)</strong> ang iba.",
    // #396 — machine-drafted, pending native review (#182).
    reportsCondition:
      "<strong>May depekto</strong>: basag at maruming itlog na naging stock sa halip na ituring na "
      + "lugi. Binibilang ang mga ito sa <strong>Bilang ng itlog</strong>, hindi kailanman gine-grade sa "
      + "kamay, kaya wala ang mga ito sa <strong>Maibebenta</strong> — pagsamahin ang dalawa para makuha "
      + "ang lahat ng naibebenta sa araw na iyon. Magpapakita ng 0 kung naka-off ang mga gradong iyon sa "
      + "Settings, at ang mga araw na naitala bago mo ito i-on ay mananatiling 0 — ang pag-on ng grado ay "
      + "hindi kailanman binabago ang nakaraang araw.",
    reportsMoney:
      "Ang <strong>Pera</strong> na tab (admin): buod ng benta para sa mga order ng range (kita / nabayaran / "
      + "natitira), <strong>Naibentang itlog</strong> — mga indibidwal na itlog sa mga kumpirmadong egg line, "
      + "kasama ang paghahati ayon sa grado — gastos kada kategorya, <strong>Gastos sa pakain kada dosena</strong> "
      + "— gastos ng pakain sa range hinati sa mga nakolektang dosena (opisyal na itlog ÷ 12; ang range na walang "
      + "itlog ay nagpapakita ng gitling). Ang pakain mula sa lot na walang unit cost ay nagdaragdag ng zero, "
      + "kaya maaaring mababa ang bilang — at <strong>basic profit</strong> — nakumpirmang kita bawas ang "
      + "nakatalang gastos, walang cost-of-goods.",
    reportsComparison: "Inihahambing ang mga pangunahing bilang sa kasin-habang panahong kaagad na nauna. Percentage points (pp) ang gamit sa mga rate; porsiyento ng pagbabago sa bilang at pera. Walang pagbabago kung zero o walang dating halaga, o nabigo ang paghahambing na pagbasa.",
    glossaryPreviousPeriodTerm: "Nakaraang panahon",
    glossaryPreviousPeriodDef: "Ang kaparehong bilang ng araw kaagad bago ang napiling report range. Percentage points ang paghahambing ng rate; sa bilang at pera, (kasalukuyan bawas dati) hinati sa absolute value ng dati, saka minultiplika sa 100. Walang pagbabago kung zero o walang dating halaga.",
    reportsThrottle:
      "<strong>Kung tinanggihan ang report</strong>: iilan lang ang report na pinapatakbo ng farm nang "
      + "sabay, para hindi mapabagal ng isang abalang screen ang app para sa lahat. Ang paghingi ng marami "
      + "nang sabay — ilang tao na sabay-sabay magbukas ng Reports, o paulit-ulit na pagsubok — ay "
      + "maaaring sumagot ng <strong>subukan ulit maya-maya</strong> sa halip na talahanayan. Walang "
      + "naitala at walang nawala: pindutin ang <strong>subukan ulit</strong> sa Reports screen "
      + "maya-maya at muling tatakbo ito gamit ang parehong mga petsang pinili mo.",

    expensesHeading: "Mga Gastos (admin)",
    expensesRecording:
      "Itala ang lumalabas na pera: petsa, kategorya, deskripsyon, at halaga sa currency ng bukid, "
      + "opsyonal na naka-link sa isang kawan. Gumagamit ang hanay ng petsa ng sariling petsa ng bukid, "
      + "hindi ng orasan ng browser sa ibang lugar, at ipinapakita nito ang tumatakbong total para sa "
      + "panahong pinili mo. Pinapamahalaan ang mga kategorya sa parehong screen. Ang pag-deactivate ng isa "
      + "ay nagtatago nito mula sa mga bagong gastos, at pinapanatili ito ng mga naitala na. Sa telepono, "
      + "pindutin ang Magdagdag ng gastos para sa form at Pamahalaan ang mga kategorya; gamitin ang mga filter "
      + "para sa panahon at kategorya at pindutin ang row para sa detalye at mga aksyon.",
    expensesClearingFilters:
      "Bumubukas ang range sa kasalukuyang buwan ng bukid. Ibinabalik ito roon ng <strong>I-clear ang mga filter</strong> na katabi ng mga kontrol — naroon ito habang may nakalistang mga row pa, hindi lang kapag "
      + "may filter nang nagtago ng lahat — at kapag walang laman ang buwan, pinapalawak ng <strong>Ipakita ang lahat ng panahon</strong> ang view sa lahat ng panahon.",
    expensesCorrections:
      "Ine-edit ng mga pagtatama ang gastos sa lugar nito (<strong>itama</strong> sa row o sa detalye sa telepono). Kung may ibang "
      + "tao na nagtama nito muna, nire-reload ng form ang mga value nila at hinihiling sa iyong mag-apply "
      + "ulit. Hindi kailanman nagbabago ang currency na kinatalaan ng isang gastos.",
    expensesAdminOnly:
      "Data ng pera ang mga gastos, kaya ang buong screen — kasama ang pagtingin — ay para sa admin lang, "
      + "hindi tulad ng mga production screen kung saan nagtatala ang manggagawa.",

    historyReconciliation: "Inihahambing ng Pagtutugma ang mga nakolektang itlog na binawasan ng mga nawala sa naibebenta at nagrado. Ang ≠ ay nangangahulugang hindi pa tugma ang bilang. Hiwalay ang bilang ng namatay.",
    historyHeading: "History",
    historyBrowse:
      "Tumingin sa mga naitalang araw-araw na entry, pinakabago muna, na-filter kada kawan at date range. "
      + "Ipinapakita ng status column ang buhay ng entry: Draft, Naisumite, Naka-lock (7+ araw na), "
      + "Na-adjust (i-hover para sa dahilan), o Na-void.",
    historyAdminActions:
      "Nagtatama ang mga admin mula rito: muling binubuksan ng <strong>i-adjust</strong> ang entry sa "
      + "parehong dalawang-hakbang na form ng Daily entry — parehong sellable na bilang, parehong grading "
      + "chip, parehong shortcut na <strong>ilagay lahat sa…</strong> — na may kailangang dahilan; "
      + "ina-undo ng <strong>i-void</strong> ang buong entry. Awtomatikong sumusunod ang stock at ang "
      + "talaan ng ibon.",
    historyDraftEdit:
      "May link na <strong>i-edit</strong> ang mga row na draft (lahat, hindi lang admin) na tumatalon "
      + "pabalik sa screen na Araw-araw na Tala na may kasamang kawan at araw na iyon — doon ine-edit ang "
      + "mga draft, hindi ina-adjust.",

    auditHeading: "Audit Log (admin)",
    auditLog:
      "Ang bawat corrective, destructive, o configuration na pagbabago ay napupunta sa audit log nang "
      + "awtomatiko: sino ang gumawa nito, kailan (UTC), ano ang naapektuhan, at ang dahilan kung mayroon. "
      + "Isinusulat ito kasabay ng pagbabago mismo — walang naiiwang bakas ang isang nabigong aksyon, "
      + "palaging may naiiwan ang isang matagumpay — at hindi kailanman ine-edit, ng kahit sino.",
    auditRecordTypeFilter:
      "Ang filter na \"Uri ng record\" sa audit log ay nagpapakita lang ng mga event para sa piniling uri. "
      + "Nililimitahan din nito ang mga pagpipilian sa \"Aksyon\" sa mga aksyon para sa uring iyon. "
      + "Nililimitahan ng Mula at Hanggang ang mga resulta sa piniling mga araw sa UTC.",
    auditClearingFilters:
      "Ni-reset ng <strong>I-clear ang mga filter</strong> na katabi ng mga kontrol na iyon ang lahat ng iyon "
      + "nang sabay. Iniiwan nito ang record na pinanggalingan mo: kapag binuksan ang log mula sa link na "
      + "Audit history ng isang row, naka-scope ito sa record na iyon, at hindi filter ang scope na iyon.",
    auditConnectedApps:
      "Kapag gumagamit ang isang tao ng <strong>nakakonektang app</strong>, gaya ng AI assistant na inaprubahan "
      + "niya, ang taong iyon pa rin ang nakapangalan sa event, at idinadagdag ng linya sa ilalim nito ang "
      + "\"sa pamamagitan ng\" at ang pangalan ng app. Ang app ang pumili ng sarili nitong pangalan, kaya "
      + "basahin ito bilang paglalarawan, hindi patunay kung sino ang gumawa ng app. Itinatago ng "
      + "<strong>Mga aksyon lang sa pamamagitan ng mga nakakonektang app</strong> ang direktang ginawa ng mga "
      + "tao. Buksan ang isang event at pindutin ang <strong>Ipakita lang ang</strong> kasunod ang pangalan ng "
      + "app para makita lang ang mga aksyon ng app na iyon.",
    auditRecordHistory:
      "Ang Mga kawan, Grado ng itlog, Kasaysayan ng pang-araw-araw na entry, Benta at Gastos ay may "
      + "kolum na Kasaysayan na nagpapakita kung sino ang gumawa ng record at kailan, at kung sino ang "
      + "huling nagbago kung mayroon man. Galing ito sa parehong audit log, kaya walang kailangang dagdag "
      + "na pahintulot: kung nakikita mo ang record, nakikita mo ang kasaysayan nito.",
    auditRecordHistoryLink:
      "Buod lang ang column na iyon, hindi ang buong kwento. Ang Mga kawan, Grado ng itlog, Kasaysayan ng "
      + "pang-araw-araw na entry, Order ng benta, at Gastos ay may sariling link na \"Kasaysayan ng audit\" "
      + "sa kani-kanilang screen na nagbubukas ng buong kasaysayan para sa record na iyon — bawat corrective "
      + "o configuration na pagbabago, hindi lang ang paglikha at ang pinakabagong pagbabago — nang hindi na "
      + "kailangang hanapin sa global na Audit log sa itaas at i-filter mo mismo. Ang Lote ng itlog naman ay "
      + "may katulad na link na \"Kasaysayan ng pagsasaayos\" — mas makitid ito sa layunin: mga manual na "
      + "write-off at recount lang ang naitala laban sa lote mismo, kaya iyon ang ipinapakita, hindi ang "
      + "buong kwento ng lote.",
    auditRecordHistorySubmit:
      "Ang pag-save at pagsumite ng pang-araw-araw na entry ay iisang gawa, hindi pagbabago. Kung ikaw "
      + "mismo ang gumawa ng dalawa, ipinapakita ka ng column na History bilang tagalikha at walang "
      + "nakalistang pagbabago. Kung iba ang nagsumite ng iyong draft, lalabas ang pagsumite nila bilang "
      + "huling pagbabago, kaya laging makikita kung sino ang nag-opisyal sa bilang ng araw na iyon. Ganito "
      + "rin ang pagkumpirma ng order ng benta. Sa alinmang paraan, ipinapakita ng column kung KAILAN ito "
      + "naisumite, dahil iyon ang sandaling pumasok sa stock ang mga itlog, at kung kailan inilaan ang "
      + "stock para sa order. Ang pagwawasto sa naka-lock na entry ay laging ipinapakita, kahit ikaw ang "
      + "gumawa nito, gayundin ang pagkansela ng sarili mong draft na order. Nakatago ang pag-edit mo sa "
      + "sarili mong draft bago isumite, dahil bahagi lang iyon ng pagsulat nito. Kung iba ang nag-edit ng "
      + "draft mo, ipinapakita ang pagbabago nila, kaya hindi kailanman nawawala ang taong naglagay ng mga "
      + "bilang na pumasok sa stock. Mula noon, ipinapakita na rin ang sarili mong mga susunod na pag-edit. "
      + "Kung ibinalik mo ang mga bilang sa gusto mo, ikaw ang pinapangalanan ng column at ang oras na "
      + "ginawa mo iyon, hindi ang pag-edit na pinalitan mo.",
    auditSystemActors:
      "May ilang tala na ang gumawa ay ang sistema, hindi isang tao, at nagpapakita ng pangalan sa loob "
      + "ng panaklong sa halip na email. Ang \"(bootstrap-admin)\" ay ang utos na gumawa ng iyong "
      + "kauna-unahang owner account, bago pa may sinumang makagawa nito. Ang \"(provision-account)\" ay "
      + "gumagawa ng bagong bukid at unang Owner nito bago makapag-sign in ang sinuman sa bukid na iyon. "
      + "Ang \"(break-glass)\" ay ang pang-emergency na utos na nagre-reset ng password kapag na-lock out "
      + "ang lahat. Ang \"(suspend-account)\" at \"(reactivate-account)\" ay nag-o-offline sa buong bukid "
      + "at muli itong ibinabalik. Ang \"(rename-account)\" ay nagbabago sa code ng bukid mo at itinatala "
      + "ang luma at bagong code. Itinatala rin ng huling apat na ito kung saang makina sila pinatakbo at "
      + "ang ibinigay na dahilan, kaya hindi kailanman anonimo ang isang emergency reset o pagbabago ng "
      + "operator. Ang \"(clear-passkeys)\" ay nag-aalis ng mga passkey bago patayin ang mga passkey o "
      + "ilipat ang site sa bagong address, at itinatala ang ibinigay na dahilan. Ang iba ay pinapangalanan "
      + "ang taong gumawa.",
    auditRecordHistoryOlder:
      "Ang mga record na ginawa bago ito idagdag ay walang linyang \"ginawa ni\". Walang entry ng paggawa "
      + "sa log para sa kanila, at walang iniimbentong bago pagkatapos. Kung nabago ang ganoong record "
      + "pagkatapos, ipinapakita pa rin ang pagbabagong iyon. Blangko lang ang kolum na Kasaysayan kapag "
      + "wala talagang anuman.",

    exportHeading: "Export at Backup (admin)",
    exportCsv:
      "Ida-download ng Export screen ang data mo bilang mga CSV file na puwede mong buksan sa kahit anong "
      + "spreadsheet — isang dataset sa isang pagkakataon, o lahat nang sabay bilang isang zip (ang "
      + "<strong>buong backup</strong>, may kasamang manifest ng bilang ng row). Magtago ng kopya sa ligtas "
      + "na lugar ayon sa sarili mong schedule; darating ang mga automatic na scheduled backup sa susunod "
      + "na phase.",
    exportFormats:
      "Naglalaman ang mga column ng pera ng minor unit (sentimo) kasama ang currency — eksaktong halaga, "
      + "hindi display formatting. ISO ang mga petsa (YYYY-MM-DD), at UTC ang mga timestamp.",

    farmSettingsHeading: "Mga Setting ng Bukid (Owner lang)",
    farmSettingsIntro:
      "Owner lang ang maaaring magbukas o magbago ng <strong>Setup → Mga Setting ng Bukid</strong>. Nandoon "
      + "ang pangalan ng bukid at ang apat na bagay na "
      + "nagdedesisyon kung paano babasahin ang lahat: <strong>time zone</strong>, <strong>locale</strong>, "
      + "<strong>currency</strong>, at <strong>sistema ng yunit</strong>. Opsyonal ang unang araw ng linggo at ang "
      + "mga format ng petsa at oras — iwanan itong blangko at ang locale ang magdedesisyon. Agad na "
      + "kumikilos ang time zone sa lahat ng lugar sa sandaling ma-save ito; naitatala ang iba pa laban sa "
      + "bukid at magtatakda kung paano ipapakita ang mga halaga, petsa, at sukat kapag dumating na ang "
      + "formatting na iyon.",
    farmSettingsTimezone:
      "Ang <strong>time zone</strong> ang araw ng bukid. Ang bawat field na nagtatala ng <em>kung kailan "
      + "nangyari ang isang bagay</em> ay bumubukas dito at tumatangging lumampas dito para sa itinatala "
      + "mo, anuman ang araw sa telepono o laptop na hawak mo. Ang mga field na iyon ay araw-araw na entry, "
      + "kawan, tubig, paggamit ng feed, pagbili ng stock, gastos, order at bayad. Kaya hindi makapag-alok "
      + "ang isang device na nauuna sa bukid ng petsang tatanggihan din naman ng pag-save. Ang mga petsang "
      + "nakatakdang mangyari sa hinaharap ay walang cap, tulad ng <strong>petsa ng expiry</strong> ng "
      + "isang item sa stock.",
    farmSettingsCurrency:
      "Naka-lock ang <strong>currency</strong> sa sandaling itala ng bukid ang una nitong halaga — isang "
      + "benta, isang bayad, isang gastos, isang produktong may presyo, o perang ginastos sa feed. "
      + "Ipinapakita ang field na naka-lock kasama ang dahilan sa halip na hayaan kang mag-type ng code na "
      + "tatanggihan naman. Hindi na muling pinepresyuhan ang anumang naitala na, kaya naman ito naka-lock.",
    farmSettingsLogo:
      "Pinapalitan ng <strong>logo</strong> ang Cluckwork mark sa sidebar para sa lahat sa bukid. PNG, "
      + "JPEG, o WebP, hanggang sa size limit na ipinapakita sa screen (2 MB bilang default) at 4096 pixel "
      + "kada gilid. Tinatanggihan ang mga animated na larawan sa halip na patagin ito. Isang muling "
      + "ginawang kopya ang na-save: tinatanggal ang mga detalye ng camera at lokasyon papasok — ang isang "
      + "larawang kinunan sa telepono ay may kasamang kung saan ito kinuha, at para sa isang bukid, iyon "
      + "ang address nito. Alisin ito at babalik ang sidebar sa Cluckwork mark.",
    farmSettingsDateTimeFormat:
      "Nag-aalok ang <strong>format ng petsa</strong> at <strong>format ng oras</strong> ng ilang "
      + "karaniwang pagpipilian sa isang dropdown. Para sa hindi nakalista, piliin ang "
      + "<strong>Custom…</strong> at mag-type ng sarili mo. Ang bawat petsa sa isang listahan ay "
      + "ipinapakita gamit ang format ng petsa, at kung wala nito, gamit ang sariling maikling anyo ng "
      + "locale ng farm. Ang mga listahang iyon ay mga pang-araw-araw na entry, lote ng itlog, order, "
      + "bayad, gastos, tala ng feed at tubig, at ulat, kaya buksan ang alinman sa mga ito para makita ang "
      + "custom value. Palaging ligtas ang mga preset. Wala pang nagpapakita ng oras gamit ang format ng "
      + "oras, kaya hindi makikita ngayon ang isang maling custom na oras.",
    farmSettingsSquareLogo:
      "Lumalabas ang logo sa sidebar nang halos kasingtaas ng isang linya ng teksto. Maganda ang tingin "
      + "doon ng simple at maigsing-crop na marka at ng <strong>malawak na wordmark</strong> — pinananatili "
      + "ng wordmark ang sarili nitong hugis at ginagamit ang pahalang na espasyo sa halip na maipit sa "
      + "isang parisukat. Ang hindi umuubra sa sukat na iyon ay ang detalyadong larawan o masikip na eksena: "
      + "lumiliit ito hanggang hindi na mabasa. Ilagay ang detalyadong larawan sa banner ng bukid, kung saan "
      + "ipinapakita ito nang buong sukat.",
    farmSettingsBanner:
      "Ang <strong>banner</strong> ay pangalawa, independiyenteng larawan na ipinapakita nang buong-laki sa "
      + "isang splash screen kaagad pagkatapos mag-log in, isang beses kada session — maganda rito ang "
      + "malawak o detalyadong larawan, hindi katulad ng maliit na logo sa sidebar sa itaas. May sarili "
      + "itong limitasyon sa laki (5 MB bilang default) at sariling presensya: puwedeng magkaroon ang "
      + "isang bukid ng logo, banner, pareho, o wala. Kung wala, nilalaktawan nang buo ang splash.",
    farmSettingsCountingUnit:
      "<strong>Yunit ng pagbilang sa Daily Entry</strong> ang nagtatakda kung magkano ang bilang ng mga "
      + "+/− na button ng entry screen para sa lahat sa bukid — isang itlog, o isang pack unit tulad ng "
      + "Tray (30 bawat tap). Ang mga yunit lang na may aktibong depinisyon ng itlog-bawat-yunit sa "
      + "Products screen ang mapipili, at maaari itong i-override ng bawat tao para sa sarili nila sa "
      + "kanilang Account screen.",
    farmSettingsWorkerSaleAllocation:
      "Kinokontrol ng <strong>Paglalaan ng benta ng manggagawa</strong> kung saang mga lote ng itlog maaaring "
      + "kumuha ng stock ang benta ng isang nakatalagang plain Worker kapag nagkukumpirma ng order: "
      + "nakatalagang kawan lang (default) o lahat ng kawan sa bukid. Ang mga kumpirmasyon ng Owner, Manager, "
      + "at Sales ay laging farm-wide, anuman ang setting na ito (hindi makakumpirma ng benta ang Read-only).",
    farmSettingsMaxDiscount:
      "Ang <strong>Pinakamataas na diskwento</strong> ay ang pinakamalaking diskwento na maaaring "
      + "ilagay ng isang user na Benta o Manggagawa sa isang linya ng benta, bilang buong porsyento ng "
      + "presyo sa listahan ng linyang iyon. Iwanang blangko para walang limitasyon. <strong>Hindi "
      + "pareho ang 0 at ang blangko</strong>: ibig sabihin nito ay walang maibibigay na diskwento ang "
      + "mga tauhan ng benta. Hindi nililimitahan nito ang mga Owner at Manager, at maaari nilang "
      + "kumpirmahin ang order na lalampas dito.",

    farmPaletteHeading: "Paleta ng Bukid",
    farmPaletteIntro:
      "Ang mga setting ng bukid ay nagpapahintulot sa isang Owner na pumili ng accent color na ginagamit "
      + "sa buong app para sa lahat sa bukid: Talong, Kagubatan, Slate, o Terracotta. Kapag pumili ng paleta, "
      + "makikita ang preview sa buong app mo nang hindi ito nase-save. Piliin ang I-save ang mga setting "
      + "para manatili ito para sa lahat; babalik ang naka-save na paleta kapag umalis ka o pumalya ang pag-save."
      + " Naaalala rin ng bawat device ang paleta para sa bawat bukid, kaya maaaring lumabas ang sariling "
      + "kulay ng isang bukid sa sign-in screen bago pa mag-sign in ang sinuman: kapag binuksan mo ang link "
      + "ng bukid na iyon, o kapag iisang bukid lang ang naaalala ng device. Ang device na nakakaalala ng "
      + "ilang bukid ay nagpapakita ng default na kulay hangga't hindi ka nag-sign in, at inaalis ng "
      + "Kalimutan ang bukid na ito ang naaalalang kulay ng bukid na iyon kasama ang code nito.",
    farmPaletteLightNight:
      "Magkahiwalay at personal ang light mode at night mode. Pumipili ang bawat tao ng sarili nila gamit "
      + "ang toggle sa sidebar, sa bawat device, at hindi kailanman ino-override ito ng paleta ng bukid — "
      + "dinisenyo ang bawat paleta para gumana sa pareho.",

    accountHeading: "Ang Iyong Account",
    accountPassword:
      "Ang <strong>Palitan ang password</strong> ay nangangailangan ng kasalukuyan mong password at nagsa-sign out "
      + "sa iba mong device — magagawa ito ng bawat role para sa sarili nila. Kung may passkey ka at magagamit ito "
      + "sa web address na ito, kukumpirmahin ng <strong>Palitan ang password</strong> gamit ang passkey mo sa "
      + "pag-submit (o gamitin ang <strong>Gumamit ng authenticator code</strong> kung may authenticator app ka "
      + "rin); kung authenticator app lang, hihingi ito ng code.",
    accountLanguage:
      "Ang <strong>Wika</strong> ay nagpapalit ng interface para lang sa iyo, agad-agad, sa bawat device "
      + "na pinag-sign in mo. Sa unang pagpalit mo sa isang wika sa isang device, kailangan mo ng koneksyon "
      + "sa internet. Pagkatapos nito, gagana na rin ito offline.",
    accountCountingUnit:
      "<strong>Yunit ng pagbilang sa Daily Entry</strong> — kung magkano ang bilang ng IYONG mga tap ng "
      + "+/−, na nag-o-override sa default ng bukid mula sa Settings. Pumili ng pack unit tulad ng Tray "
      + "para magbilang bawat tray, o sundin ang default ng bukid para awtomatikong sumunod sa iyo ang "
      + "isang susunod na pagbabago sa buong bukid.",
    accountSecurity:
      "Ino-on ng <strong>Seguridad</strong> ang two-factor authentication gamit ang <strong>I-set up</strong>: "
      + "i-scan ang QR code gamit ang iyong authenticator app, ilagay ang code nito, tapos i-save ang sampung "
      + "recovery code na isang beses lang nitong ipapakita. "
      + "Mananatili ang mga ito sa screen, kahit pumunta ka sa ibang page, hanggang lagyan mo ng tsek na na-save "
      + "mo ang mga ito. Inaalis din ang mga ito kapag nag-sign in o nag-sign out ka sa ibang tab, o kapag "
      + "natapos ang iyong session, at bibigyan ka ng <strong>Gumawa ulit</strong> ng bagong set. "
      + "Kapag naka-on na, pinapalitan ng <strong>Gumawa "
      + "ulit</strong> ang iyong mga recovery code, inililipat ng <strong>Palitan ang authenticator app</strong> "
      + "ang Cluckwork sa bagong phone, at inaalis ito ng <strong>I-off</strong>. Kinukumpirma muna ng bawat "
      + "aksyon na ikaw ito: gamit ang iyong passkey kapag mayroon ka at magagamit ang mga passkey sa web address "
      + "na ito (ipinapakita ang \"Gamitin ang iyong passkey para kumpirmahin ang aksyong ito.\" sa itaas ng button "
      + "ng aksyon, na may <strong>Gumamit ng password at authenticator code</strong> kapag may app ka rin), "
      + "password at code kapag naka-on ang two-factor authentication nang walang passkey, o password lang kapag "
      + "wala sa dalawa. Ang pag-on, pagpapalit ng app at pag-off ay nagsa-sign out sa iba "
      + "mo pang device at mga connected app. Kung may passkey ka, nakatago ang <strong>I-off</strong> kung saan "
      + "hindi magagamit ang mga passkey sa web address na ito, dahil ang authenticator app lang ang pangalawang "
      + "hakbang na gumagana rito.",
    accountPasskeys:
      "Ang <strong>Mga passkey</strong>, sa parehong section, ay nagpapahintulot na mag-sign in ka gamit ang iyong "
      + "fingerprint, mukha o PIN ng device kapag naka-on ang mga passkey sa web address na ito. Kinukumpirma muna "
      + "ng <strong>Magdagdag ng passkey</strong> na ikaw ito — gamit ang umiiral na passkey kung mayroon ka, "
      + "password at code kapag naka-on ang two-factor authentication, o password lang — pagkatapos ay papangalanan "
      + "mo ang passkey at gagawin ito ng iyong browser. Hanggang lima ang puwede mong magkaroon. Pinapalitan ng "
      + "<strong>Palitan ang pangalan</strong> ang isang pangalan, at gayundin kinukumpirma ng <strong>Alisin</strong> "
      + "na ikaw ito. Ang pagdagdag ng una mong passkey habang naka-off ang two-factor authentication, at ang "
      + "pag-alis ng passkey, ay nagsa-sign out sa iba mo pang device at mga connected app; mananatiling naka-sign in "
      + "ang device na ito. Gumagana lang ang passkey sa web address kung saan ito ginawa, kaya kapag higit sa isa "
      + "ang address ng farm, ipinapakita ng bawat passkey ang sarili nitong address. Habang naka-off ang mga "
      + "passkey sa address na ito, <strong>Alisin</strong> lang ang natitira sa listahan, at ang user na passkey "
      + "lang ang mayroon ay makakakita ng babala na naka-disable ang button ng kumpirmasyon kung saan hindi "
      + "magagamit ang passkey. Kung saan naka-on ang mga passkey, makakakita ng mungkahi na magdagdag ng backup "
      + "ang Owner na may iisang passkey at walang authenticator app. "
      + "Ang sinumang lumaktaw sa minsang mungkahi gamit ang <strong>Hindi muna</strong> ay puwede pa ring "
      + "magdagdag ng passkey dito anumang oras.",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication.
    accountOwnerTwoFactor:
      "Kailangang mag-set up ng passkey o two-factor authentication ang mga <strong>Owner</strong>. Hanggang sa "
      + "iyong deadline, ipinapakita ng <strong>Dashboard</strong> at ng screen na <strong>Account</strong> ang "
      + "petsa at oras kung kailan ito dapat i-set up, kasama ang <strong>I-set up</strong>. Kapag naka-on ang mga "
      + "passkey sa web address na ito, binubuksan ng <strong>I-set up</strong> ang <strong>Account</strong> › "
      + "<strong>Seguridad</strong> para makapili ka ng <strong>Magdagdag ng passkey</strong> o <strong>I-set up</strong>; "
      + "habang naka-off ang mga passkey, direkta nitong binubuksan ang setup ng authenticator app. Pagkalipas ng "
      + "deadline, ang setup screen na <strong>Protektahan ang iyong account</strong> lang ang ipapakita ng Cluckwork "
      + "— na nag-aalok ng <strong>Mag-set up ng passkey</strong> (kapag naka-on at suportado rito ang mga passkey) "
      + "at <strong>I-set up ang two-factor authentication</strong> — hanggang ma-set up ang alinman, tapos bubuksan "
      + "nito ang page na hiningi mo. I-set up ito bago ang deadline: kapag bumukas ang setup screen, mawawala ang "
      + "mga pagbabagong hindi pa naka-save sa screen na kinaroroonan mo, at kailangan mo itong ilagay ulit "
      + "pagkatapos ng setup. Habang kailangan ito, dapat magpanatili ang Owner ng kahit isang factor: nakatago ang "
      + "<strong>I-off</strong> kapag wala kang passkey (at para sa sinumang may passkey, nakatago rin ang "
      + "<strong>I-off</strong> kung saan hindi magagamit ang mga passkey sa web address na ito), at "
      + "nakatago ang <strong>Alisin</strong> sa huli mong passkey kung wala kang authenticator app. Puwede pa ring "
      + "alisin ng ibang Owner ang mga passkey ng isang Owner sa screen na <strong>Mga User</strong>.",

    installHeading: "Pag-install sa Telepono",
    installIntro:
      "Puwedeng idagdag ang Cluckwork sa home screen ng isang telepono o tablet, kung saan makukuha nito "
      + "ang sariling icon at magbubukas sa sariling window nang walang browser bar — mas maraming espasyo "
      + "para sa mga entry screen at mas mabilis na maabot sa kulungan. Parehong app pa rin ito, hindi "
      + "hiwalay na download, kaya walang kailangang i-update mula sa isang app store.",
    installSteps:
      "<strong>Android (Chrome):</strong> buksan ang menu at piliin ang <strong>I-install ang app</strong> o "
      + "<strong>Idagdag sa Home Screen</strong>. <strong>iPhone/iPad (Safari):</strong> i-tap ang "
      + "<strong>Share</strong>, pagkatapos ay <strong>Idagdag sa Home Screen</strong>.",
    installHttps:
      "Inaalok lang ang pag-install sa isang secure (<strong>https</strong>) address. Kung naaabot ng "
      + "bukid mo ang Cluckwork sa isang plain na <strong>http</strong>, hindi lalabas ang opsyon. Walang "
      + "sira, at gumagana pa rin ang app nang eksakto tulad ng sa browser.",
    installOffline:
      "<strong>Hindi</strong> ginagawang offline ang app ng pag-install. Kailangan pa rin nito ng koneksyon "
      + "para mag-load at mag-save; ang mga screen lang ng app mismo ang naka-save sa device para mabilis "
      + "itong magsimula. Nakaplano pang trabaho ang pagtatala habang offline, hindi isang bagay na "
      + "binubuksan ng pag-install.",
    installNewVersion:
      "Kapag may binagong bersyon, makikita mo ang <strong>\"May bagong bersyon ng Cluckwork na handa "
      + "na\"</strong>. Hinihintay ka nito sa halip na mag-reload habang nagta-type ka — pindutin ang "
      + "<strong>I-reload</strong> kapag maganda ang timing mo, o <strong>Mamaya</strong> at magtatanong "
      + "ulit ito sa susunod. Walang mawawala sa pag-iwan nito.",

    mistakesHeading: "Pagtatama ng mga Pagkakamali",
    mistakesIntro:
      "Kailangan ng sign-in ng admin ang bawat ayos sa talahanayang ito (tingnan ang \"Sino ang puwedeng "
      + "gumawa ng ano\") — nagtatala ang manggagawa, nagtatama ang admin. Ang isang eksepsiyon: nagtatala "
      + "pa rin ang isang <em>draft</em>, hindi nagtatama, kaya ine-edit ng manggagawa ang sarili nilang "
      + "draft.",
    mistakesTableMistakeHeader: "Pagkakamali",
    mistakesTableFixHeader: "Ayos",

    mistakesRow1Mistake: "Naubos o na-archive ang maling kawan",
    mistakesRow1Fix: "Mga Kawan → <strong>Reactivate</strong> (buong ma-rereverse)",

    mistakesRow2Mistake: "Maling bilang ng ibon",
    mistakesRow2Fix: "Mga Kawan → talaan ng ibon → <strong>Adjustment</strong> (kahit anong direksyon)",

    mistakesRow3Mistake: "Nakumpirma ang maling order ng benta",
    mistakesRow3Fix:
      "Benta → buksan ang order → <strong>I-void ang order</strong> (babalik ang stock sa mga lote nito; "
      + "kailangan ng dahilan). Kung may naitalang bayad dito, i-void muna iyon.",

    mistakesRow4Mistake: "Naitalang maling bayad",
    mistakesRow4Fix:
      "Benta → buksan ang order → mga bayad → <strong>i-void</strong> (kailangan ng dahilan): mananatili "
      + "ang row at tataas muli ang nakabinbin na halaga.",

    mistakesRow5Mistake: "Maling <em>dami</em> sa isang pagbili ng feed / nasirang feed",
    mistakesRow5Fix:
      "Imbentaryo → buksan ang item → <strong>I-tama ang stock</strong> (Adjustment o Discard laban sa "
      + "lote; kailangan ng dahilan). Mga dami lang ang puwedeng itama — hindi pa puwedeng ayusin ang "
      + "maling gastos, petsa, o numero ng lote, kaya siguraduhin muna ang mga iyon bago mag-save.",

    mistakesRow6Mistake: "Sobra o kulang ang naitalang paggamit ng feed",
    mistakesRow6Fix:
      "Parehong form ng pagtatama: ibinabalik ng isang positibong Adjustment sa lote ang labis na nagamit "
      + "na stock (hanggang sa natanggap nito); inaalis naman ng negatibong isa ang kulang na naitalang "
      + "stock. Nananatiling nakatala ang rekord ng paggamit mismo at ang tantiya ng gastos nito — "
      + "inaayos ng mga pagtatama ang stock, hindi ang history.",

    mistakesRow7Mistake: "Maling rekord ng tubig",
    mistakesRow7Fix:
      "Tubig → <strong>tama</strong> sa rekord — nae-edit sa lugar nito ang dami, source, metro, at tala "
      + "(walang stock sa likod ng tubig). Naka-fix ang kawan at petsa: kung mali ang napili, itala ito "
      + "ulit sa tamang isa.",

    mistakesRow8Mistake: "Maling numero sa isang <em>naisumiteng</em> araw-araw na entry",
    mistakesRow8Fix:
      "History → <strong>i-adjust</strong> (admin) — kabuuan, nawala, mortality, at hati ng grado, may "
      + "kasamang kinakailangang dahilan. Dapat eksaktong tumugma ang mga naitamang grado sa naitamang "
      + "naibibentang bilang, ang parehong panuntunan na ginagamit ng Isumite, at naka-block ang "
      + "<strong>I-save ang pag-adjust</strong> hangga't hindi pa tumutugma ang mga ito. Awtomatikong "
      + "tumutugma ang stock at ang talaan ng ibon, pero hindi na kailanman puwedeng bawasan ang mga itlog "
      + "na nabenta na: tinatanggihan ang pagbawas ng isang grado sa ibaba ng nabenta na. Nananatiling "
      + "nakikita ang mga naunang value sa entry.",

    mistakesRow9Mistake: "Ang buong <em>naisumiteng</em> entry ay mali (maling kawan o araw)",
    mistakesRow9Fix:
      "History → <strong>i-void</strong> (admin, kailangan ng dahilan): nawawalan ng laman ang mga lote ng "
      + "itlog nito, ibinabalik ang mga namatay sa talaan ng ibon, at nananatiling Na-void ang entry. "
      + "Tinatanggihan kung nabenta na ang alinman sa mga itlog nito — i-void muna ang benta. Pinapalaya "
      + "ng pag-void ang araw: puwede nang itala ang tamang entry para sa parehong kawan at petsa.",

    mistakesRow10Mistake: "Pagkakamali sa isang entry o order na <em>draft</em>",
    mistakesRow10Fix:
      "I-edit ito — nae-edit ang lahat: mga numero ng draft, linya ng grado, at linya ng order (mga draft "
      + "na entry: History → <strong>i-edit</strong> tumatalon sa screen na Araw-araw na Tala na may "
      + "kasamang araw). Naka-fix pa rin ang kawan/petsa ng isang entry at ang customer/petsa ng isang "
      + "order: kung mali ang napili, itala na lang ito ulit sa tamang isa (at kanselahin ang maling draft "
      + "na order).",

    // machine-drafted (#182) — pending native review. Task 33 (B6b): the
    // glossary table (37 rows) + closing repo-note. Keys and tags mirror
    // en.ts exactly — catalogParity enforces key-set and tag parity.
    // Domain nouns follow this pack's existing loanword precedent seen
    // above (Stock, Currency, FIFO, Packed unit, Adjustment, Discard,
    // Navigation, Cull, Mortality, Deplete, Archive kept English;
    // void/confirm/cancel/adjust/reactivate as the established
    // i-void/kumpirmahin/kanselahin/i-adjust/i-reactivate verb loanwords).
    // The "specs/product/GLOSSARY.md" path inside glossaryRepoNote's <code>
    // tag is kept literal (untranslated), per the Task 33 brief.
    glossaryHeading: "Glossary",

    glossaryNavigationTerm: "Navigation",
    glossaryNavigationDef:
      "Nasa sidebar sa kaliwa ang mga screen sa computer. Sa telepono, Dashboard ang una sa apat na tab sa "
      + "ibaba. Nasa ilalim ng Higit Pa ang mga screen na wala sa mga tab.",

    glossaryPageLoadingTerm: "Pag-load ng page",
    glossaryPageLoadingDef:
      "Ang maikling mensaheng ipinapakita habang binubuksan ng Cluckwork ang isang screen na hindi pa nalo-load. Magagamit pa rin ang navigation, at nawawala ang mensahe kapag handa na ang screen.",

    glossarySelectedRecordInspectorTerm: "Inspector ng napiling record",
    glossarySelectedRecordInspectorDef:
      "Sa mga screen na Mga Customer, Mga Produkto, Mga Grado, Mga Kawan, at Mga User, ang pag-click o pag-activate sa isang "
      + "row ay nagpapakita ng buong detalye nito sa isang panel na nakadikit sa ilalim ng listahan, sa halip "
      + "na isang popup. Patuloy na nag-iisa mag-scroll ang table sa itaas, at nananatiling malinaw na markado "
      + "ang napiling row. "
      + "Inaalis ng Isara ang inspector o Escape ang pagpili at ibinabalik ang focus sa row na iyon. "
      + "Sa telepono, nasa inspector ang mga aksyon ng row; makikita rin ang mga ito sa row sa mas malalaking screen. "
      + "Sa Mga User, pumili ng row ng ibang user para gamitin ang password, "
      + "palitan ang email, mga kawan, i-reset ang two-factor, at i-disable o i-enable sa panel na ito.",

    glossarySearchablePickerTerm: "Picker na may search",
    glossarySearchablePickerDef:
      "Ang search-habang-nagta-type na control na ginagamit sa mga field ng pangalan ng kawan at customer. "
      + "Ang pag-type ay nag-e-explore ng mga resulta nang hindi binabago ang kasalukuyan mong napili; "
      + "pindutin ang <strong>Enter</strong> o i-click ang isang resulta para piliin ito, o "
      + "<strong>Escape</strong> para kanselahin at panatilihin ang dating napili. Kumukuha ng karagdagang "
      + "resulta ang <strong>Mag-load ng higit pa</strong>, at inuulit ng <strong>Subukan ulit</strong> ang "
      + "isang search o load-more na nabigo. Ang naalala o naka-link na pangalang hindi na mahanap ay "
      + "ipinapakita bilang <strong>Hindi available</strong>.",

    glossaryOperationalDayTerm: "Araw ng operasyon",
    glossaryOperationalDayDef:
      "Ang petsa ay ang araw sa kalendaryo ng iyong bukid, batay sa sariling time zone ng bukid at hindi "
      + "sa relong nasa ibang lugar. Ito ang parehong \"ngayon\" saanman: kung ano ang bilang na petsang "
      + "darating kapag nagtatala ka ng trabaho, kailan aalis ang itlog sa withdrawal period, kung aling "
      + "itlog ang puwedeng kunin ng isang benta, ang araw na na-deplete o na-archive ang isang kawan, at "
      + "ang range na binubuksan ng mga report. Bawat field na nagtatala kung KAILAN NANGYARI ANG ISANG "
      + "BAGAY ay nagbubukas dito at hindi ito lalagpasan, kahit anong araw ang nasa device mo. Hindi "
      + "limitado ang mga petsang dapat mahulog sa hinaharap — ang petsa ng expiry ng isang item sa stock.",

    glossaryInstallToHomeScreenTerm: "Pag-install sa home screen",
    glossaryInstallToHomeScreenDef:
      "Ang pagdagdag ng Cluckwork sa home screen ng telepono o tablet mula sa browser, para magkaroon ito "
      + "ng sariling icon at magbukas sa sarili nitong window nang walang mga bar ng browser. Iisa lang "
      + "itong app, hindi hiwalay na download — walang i-a-update mula sa isang app store. Naialok lang sa "
      + "pamamagitan ng secure (https) address, at <strong>hindi</strong> nito ginagawang offline ang app: "
      + "kailangan pa rin nito ng koneksyon para mag-load at mag-save.",

    glossaryNewVersionReadyTerm: "May bagong bersyon na",
    glossaryNewVersionReadyDef:
      "Pagkatapos ng release, napapansin ng naka-install na app ang bagong bersyon sa background at "
      + "nagtatanong bago lumipat, sa halip na mag-reload habang nagta-type ka. Pindutin ang I-reload "
      + "kapag maganda ang timing mo, o Mamaya at magtatanong ulit ito sa susunod. Walang mawawala sa "
      + "pag-iwan nito — patuloy na gumagana ang tumatakbong app hanggang tanggapin mo ito.",

    glossaryTooManyReportsTerm: "Masyadong maraming report nang sabay",
    glossaryTooManyReportsDef:
      "Iilan lang ang report na pinapatakbo ng farm nang sabay, para hindi mapabagal ng isang abalang "
      + "screen ang app para sa lahat. Kapag lumampas doon, sasagot ang report na subukan ulit maya-maya "
      + "sa halip na pumila. Walang naitatala at walang nawawala — pindutin ang subukan ulit sa Reports "
      + "screen maya-maya; muling tatakbo ito gamit ang parehong mga petsang pinili mo. May sariling "
      + "alokasyon ang bawat farm, kaya hindi kailanman nauubos ng report ng ibang farm ang sa iyo.",

    // #532 — the login screen asks for it before the email, because one
    // email can belong to several farms.
    // (machine-drafted, pending native review)
    glossaryFarmCodeTerm: "Code ng bukid",
    glossaryFarmCodeDef:
      "Ang maikling code na nagpapaalam sa bukid mo sa screen ng sign in. Isinusulat mo ito bago ang "
      + "iyong email, dahil maaaring nasa ilang bukid ang iisang email address at ang code lamang ang "
      + "nagsasabi kung alin ang ibig mo sabihin. Lowercase ito. Bihira itong magbago, ngunit maaari itong "
      + "baguhin ng operator kapag hiniling, at pagkatapos noon ay gagamitin mo na ang bagong code sa "
      + "pag-sign in. Naaalala ng screen ng sign in ang huling 10 bukid na naka-sign in ka sa device na "
      + "ito, pinakabago muna, at inaalok ang mga ito sa isang pumipili kahit isa lang ang natatandaan, "
      + "para hindi mo na kailangang i-type ang code. Ang bawat natatandaang bukid ay maaaring kalimutan "
      + "nang hiwalay gamit ang kontrol nitong Kalimutan, pagkatapos ng isang kumpirmasyon. Ang aalis ay "
      + "ang bukid na iyon lamang sa device na ito, at wala nang ibang binubura, hindi ang iyong wika, ang "
      + "iyong theme, o anumang ibang preference. Ang link tulad ng /login?farm=<code> ang pumupuno ng code "
      + "para sa iyo at nilalaktawan ang listahan. Kapag nag-sign in gamit ang passkey, kung saan naka-on ang mga "
      + "passkey sa web address na ito, hindi kailangan ang code ng bukid dahil pinapangalanan ng passkey ang bukid "
      + "nito. Kung hindi mo alam ang code ng bukid mo, tanungin ang "
      + "iyong administrator, na maaaring hanapin ito para sa iyo.",

    glossaryLoginEmailTerm: "Email sa pag-sign in",
    glossaryLoginEmailDef:
      "Ang address na ginagamit kasama ng code ng bukid para mag-sign in. Maaari itong palitan agad ng Owner "
      + "sa Users screen; hindi na gagana ang lumang address, matatapos ang mga bukas na session, at walang "
      + "ipinapadalang confirmation email.",

    // #533 (machine-drafted, pending native review)
    glossaryFarmProvisioningTerm: "Pag-provision ng bukid",
    glossaryFarmProvisioningDef:
      "Ang command para lamang sa operator na gumagawa ng bagong bukid, ng mga default na egg grade at "
      + "conversion ng naka-pack na unit nito, at ng una nitong Owner sa iisang transaksyon. "
      + "Nagsisimula sa UTC ang bukid; pagkatapos palitan ng Owner ang isang-gamit na password sa unang "
      + "pag-sign in, pipiliin nila ang IANA timezone ng bukid sa Settings. "
      + "Tumatakbo ito sa labas ng app; hindi ito pinapatakbo ng mga user ng bukid.",

    glossaryTooManySignInAttemptsTerm: "Masyadong maraming pagtatangkang mag-sign in",
    glossaryTooManySignInAttemptsDef:
      "Rate-limited ang pag-sign in para pabagalin ang panghuhula ng password: masyadong maraming "
      + "pagtatangka mula sa iisang lugar sa loob ng ilang minuto ay tatanggihan gamit ang mensaheng ito "
      + "hanggang lumipas ang maikling paghihintay. Hindi nito naaapektuhan ang session na naka-sign in "
      + "na.",

    // #532 (machine-drafted, pending native review)
    glossaryForcedReauthTerm: "Ilang bukid sa isang browser",
    glossaryForcedReauthDef:
      "May hiwalay na ligtas na session cookie ang bawat bukid, kaya hindi maaaring palitan o burahin ng isang "
      + "bukid ang session ng iba. Naaalala ng tab ang napili nitong bukid kapag nag-reload. Kapag nakakita ang "
      + "tab na walang natatandaang bukid ng ilang session, babalik ito sa pag-sign in sa halip na "
      + "manghula; piliin ang code ng bukid na gusto mo.",

    // #308/#356/#360 (machine-drafted, pending native review)
    glossaryAppConsentTerm: "Pagkonekta ng app",
    glossaryAppConsentDef:
      "Pag-apruba sa isang panlabas na app, gaya ng AI assistant, na kumilos bilang ikaw. Makikita mo ang hinihingi "
      + "nito, aalisin mo ang tsek sa ayaw mo, at kukumpirmahin mo gamit ang <strong>Payagan</strong>; hindi ito "
      + "makakagawa ng higit sa role mo. Humihingi ng step-up na kumpirmasyon ang bawat koneksyon, at kapareho ng "
      + "<strong>Kanselahin</strong> ang pag-alis ng lahat ng tsek. Kapag nakuha ng Cluckwork ang mga "
      + "detalye ng app mula sa sarili nitong website, ipinapakita ng screen ang <strong>Beripikadong domain</strong> "
      + "at ang address ng website na iyon; kung hindi, <strong>Hindi beripikadong app</strong> ang nakasulat. Alinman "
      + "dito, ang app ang pumili ng sarili nitong pangalan. Para bigyan ang app ng mga bagong pahintulot, ikonekta itong muli at lagyan ng tsek ang mga ito: may markang "
      + "<strong>Bago</strong> ang bawat bagong pahintulot, at <strong>Hindi pinapayagan ng role mo</strong>, na walang checkbox, ang hindi magagamit ng role mo. Para mag-alis ng pahintulot, idiskonekta ang app, saka ikonekta ito ulit. "
      + "Kapag may passkey ka (at magagamit ang mga passkey sa web address na ito), ipinapakita ng screen ang \"Gamitin ang iyong passkey para kumpirmahin ang aksyong ito.\" sa itaas ng <strong>Payagan</strong> (na may <strong>Gumamit ng password at authenticator code</strong> kung may app ka rin); kapag two-factor authentication lang, humihingi ito ng password at code; kapag wala sa dalawa, password lang. Para sa user na passkey lang ang mayroon kung saan hindi magagamit ang passkey, may babala at naka-disable ang <strong>Payagan</strong>.",
    glossaryStepUpAuthTerm: "Karagdagang pagpapatunay (step-up)",
    glossaryStepUpAuthDef:
      "Isang karagdagang tsek bukod sa pagiging naka-sign in: bago gumawa ng kahit anong user, mag-reset ng "
      + "password ng kahit sinong user, magpalit ng tungkulin ng kahit sinong user, magpalit ng email sa pag-sign in, "
      + "mag-disable ng user, muling mag-enable ng user, mag-reset ng two-factor authentication ng user, mag-alis ng mga passkey ng user, "
      + "mag-assign ng manggagawa sa isang kawan, o mag-alis ng "
      + "assignment ng manggagawa sa isang kawan, hinihiling ng Users screen na kumpirmahing ikaw ito "
      + "mismo sa dialog. Kinukumpirma nito na ikaw talaga bago magbigay — o mag-alis — ng access. "
      + "Hindi muling hinihingi ito sa mga pagbabago ng display name. "
      + "Kapag may passkey ka (at magagamit ang mga passkey sa web address na ito), ipinapakita ng dialog ang \"Gamitin ang iyong passkey para kumpirmahin ang aksyong ito.\" sa itaas ng karaniwang button ng aksyon, at inaalok ang Gumamit ng password at authenticator code kung may app ka rin. "
      + "Kapag naka-on ang two-factor authentication nang walang passkey, humihingi ito ng password at authenticator o recovery code; kapag wala sa dalawa, password lang. "
      + "Kung saan hindi magagamit ang passkey, ang user na passkey lang ang mayroon ay makakakita ng babala at naka-disable ang button ng aksyon. "
      + "Sa Account › Seguridad, pareho ang kumpirmasyong ginagamit ng I-set up, Palitan ang authenticator app, Gumawa ulit, I-off, Magdagdag ng passkey, at ng Alisin sa isang passkey.",
    glossarySomethingWentWrongScreenTerm: "Screen na \"Something went wrong\"",
    glossarySomethingWentWrongScreenDef:
      "Ipinapakita ito ng isang screen kapag may error, sa halip na maging blangko. Ligtas ang naka-save "
      + "na data — maaaring kailanganin mong muling i-type ang anumang tina-type mo pa; i-tap ang "
      + "I-reload o Bumalik sa dashboard. Naglalaman ang \"Error details\" ng mensahe para sa screenshot.",

    glossaryDailyEntryTerm: "Araw-araw na Tala",
    glossaryDailyEntryDef: "Ang araw ng isang kawan: itlog ayon sa grado, nawala, namatay. Ang pag-grade nang lampas sa kabuuan ay nagpapataas nito para tumugma. Draft hanggang isumite.",

    glossaryCaptureStatusTerm: "Katayuan ng pagtatala",
    glossaryCaptureStatusDef: "Kung may araw-araw na tala ngayong araw ang bawat aktibong kawan. Ipinapakita ng Koleksyon ngayong umaga ang isang hanay bawat kawan, una ang mga walang tala, at itinuturing na may tala ang mga draft. May pahina ang listahan sa loob ng panel — anim na bahay-manukan bawat pahina sa telepono, walo sa mas malapad na screen — kaya naaabot ang lahat; sinasaklaw ng progress bar at ng bilang ng bahay-manukan ang lahat, hindi lang ang pahinang nakikita. Ang Walang tala ay nakalink sa Araw-araw na Tala para sa kawan at araw na iyon.",

    glossaryLayRateStripScaleTerm: "Sukat ng guhit ng dami ng itlog bawat inahin",
    glossaryLayRateStripScaleDef: "Isinusukat ng guhit ng Dami ng itlog bawat inahin ang mga bar nito sa pinakamataas na kumpletong araw. Kapag walang kumpletong araw sa panahong iyon, isinusukat ito sa pinakamataas na hindi kumpletong araw sa halip, at sinasabing \"mga araw na hindi kumpleto lamang\" para hindi mabasa ang mga bar bilang kabuuang ani ng bukid.",

    glossaryLayRateRangeTerm: "Saklaw ng dami ng itlog bawat inahin",
    glossaryLayRateRangeDef: "Ang panahong iginuguhit ng kard na Dami ng itlog bawat inahin: ang huling 7 o 14 kumpletong araw, o sariling saklaw na dalawang petsa hanggang 14 araw. Isang bar bawat araw ang iginuguhit ng kard at walang mas magaspang, kaya tinatanggihan sa form ang mas mahaba sa halip na iguhit sa ibang sukat. Palaging nagtatapos kahapon o mas maaga ang panahon, naaalala ang pinili sa device na ito, at inihahambing ng hen-day ang napiling panahon sa naunang panahong kasintagal nito.",

    glossaryExpandedLayRateChartTerm: "Pinalaking tsart ng dami ng itlog bawat inahin",
    glossaryExpandedLayRateChartDef: "Binubuksan ng kontrol na <strong>Palakihin</strong> sa kard na Dami ng itlog bawat inahin ang parehong tsart sa buong screen, kung saan nag-aalok ang <strong>Saklaw</strong> ng huling 30 tapos na araw o ng <strong>Sariling saklaw…</strong> na hanggang 365, na hiwalay na naaalala sa window ng kard. Sa itaas ng arawang mga bar ay may mapa ng buong saklaw na may kahong nagtatakda sa mga araw na nasa screen: ang pag-scroll o pag-swipe sa mga bar ay naggagalaw sa kahon, at ang pagpindot sa mapa ay nag-iiscroll ng window doon. Inililipat ng mga pager button, ng Page Up at ng Page Down ang window nang hindi ginagalaw ang pinili. Lumalapad ang mga bar ng saklaw na kasya sa screen hanggang mapuno ang tsart; nananatiling makitid ang mga bar ng mas mahabang saklaw at nag-i-scroll ito, na bumubukas sa pinakabagong araw sa kanang gilid. Isinasara ito ng <strong>Bumalik sa dashboard</strong> o ng Escape at ibinabalik ang focus sa Palakihin.",

    glossaryLayRateFlockScopeTerm: "Saklaw ng kawan sa dami ng itlog bawat inahin",
    glossaryLayRateFlockScopeDef: "Maaaring ipakita ng kard ng Dami ng itlog bawat inahin sa Dashboard ang Lahat ng kawan o isang piniling kawan. Sinusunod ng buong kard ang pinili — ang guhit, pagkakumpleto, ang average, at parehong panahon ng paghahambing ng postura — at galing sa server ang mga bilang, hindi sa pag-filter ng tanawin ng Lahat ng kawan. Hindi nagbabago ang ibang bahagi ng Dashboard.",

    glossaryEggLotTerm: "Lote ng itlog",
    glossaryEggLotDef:
      "Isang may petsang batch ng maibebentang itlog ng isang grado, ginawa sa pamamagitan ng pagsumite "
      + "ng entry. Ang stock ay ang kabuuan ng mga lote.",

    glossaryGradeTerm: "Grado",
    glossaryGradeDef: "Isang grading bucket (sukat, kalidad, o custom). Ang mga gradong nabebenta ay puwedeng ibenta.",

    glossaryLowStockFloorTerm: "Pinakamababang stock",
    glossaryLowStockFloorDef:
      "Isang opsyonal na punto ng babala bawat grado, sa bilang ng itlog, na itinatakda ng Owner sa Mga "
      + "Grado ng Itlog. Kapag bumaba ang available na stock ng isang grado sa pinakamababang stock nito, "
      + "minamarkahan ito ng Stock at ng Dashboard, pati na ang gradong tuluyang naubos. Hindi kasama ang "
      + "mga itlog na may restriksyon dahil hindi pa ito maibebenta. Ang gradong walang nakatakdang halaga "
      + "ay hindi nagbabala, at ang pinakamababang stock ng na-deactivate na grado ay wala sa serbisyo "
      + "hanggang muli itong maging aktibo.",

    glossaryEggMovementLedgerTerm: "Talaan ng galaw ng itlog",
    glossaryEggMovementLedgerDef:
      "Ang history line by line sa likod ng balanse ng isang lote ng itlog: papasok na production, "
      + "palabas na benta, at mga pagtatama at void na may kaukulang sign.",

    glossaryStockWriteOffTerm: "Write-off ng stock",
    glossaryStockWriteOffDef:
      "Pagwawasto ng Owner/Manager na nag-aalis ng nawalang itlog mula sa isang lote (nabasag, nasira, nagamit "
      + "sa bahay) o naglalapat ng recount, na may kinakailangang dahilan. Binabago lamang nito ang available ng "
      + "lote — hindi ginagalaw ang mga bilang ng produksyon ng araw. Maaaring magbalik ng itlog ang recount "
      + "hanggang sa dating na-write off.",
    glossaryFifoTerm: "FIFO",
    glossaryFifoDef:
      "\"First in, first out\" — palaging kinukuha muna ng benta at ng paggamit ng feed ang pinakalumang "
      + "stock.",
    glossaryWorkerSaleAllocationTerm: "Paglalaan ng benta ng manggagawa",
    glossaryWorkerSaleAllocationDef:
      "Ang setting ng bukid na nagpapasya kung ang kumpirmasyon ng benta ng isang nakatalagang plain Worker "
      + "ay kukuha lang mula sa kanilang nakatalagang kawan (default) o mula sa buong bukid.",

    glossaryCullTerm: "Cull",
    glossaryCullDef: "Mga ibong sadyang inalis sa isang kawan (naibenta, pinatay, ibinigay) — hindi kamatayan.",

    glossaryMortalityTerm: "Mortality",
    glossaryMortalityDef:
      "Mga kamatayan, itinatala sa araw-araw na entry; awtomatikong napupunta sa talaan ng ibon kapag "
      + "isinumite.",

    glossaryDepleteTerm: "Deplete",
    glossaryDepleteDef:
      "Markahan ang isang kawan na wala nang natitirang ibon. Nananatili ang history; ma-rereverse gamit "
      + "ang Reactivate.",

    glossaryArchiveTerm: "Archive",
    glossaryArchiveDef: "Itago ang tapos na kawan mula sa araw-araw na trabaho. Ma-rereverse gamit ang Reactivate.",

    glossaryWithdrawalRestrictionTerm: "Withdrawal restriction",
    glossaryWithdrawalRestrictionDef:
      "Isang hold sa mga itlog habang may withholding period ng gamot. Darating kasabay ng medication "
      + "tracking — wala pang naglalagay ng restriction sa ngayon, kaya pamahalaan muna ang withholding "
      + "period sa labas ng Cluckwork.",

    glossaryProductTerm: "Produkto",
    glossaryProductDef:
      "Ang ibinebenta mo — tumuturo ang isang produktong itlog sa isang grado (ang pinagmumulan ng stock "
      + "nito) at may dalang selling unit at default na presyo.",

    glossaryPackedUnitTerm: "Packed unit",
    glossaryPackedUnitDef:
      "Ilang itlog ang laman ng isang dosena/tray/karton/case sa bukid mo. Iniingatan ng bawat linya ng "
      + "benta ang bilang na ipinagbenta dito.",
    glossaryCountingUnitTerm: "Yunit ng pagbilang",
    glossaryCountingUnitDef:
      "Kung magkano ang bilang ng bawat tap ng mga − / + na button ng Daily Entry — isang itlog, o isang "
      + "packed unit tulad ng tray. Default ng bukid sa Settings; ang sarili mong pili sa iyong Account "
      + "screen. Ipinapakita ng mga button ang halaga (−30 / +30) kapag hindi ito isa.",

    glossarySalesLineTerm: "Linya ng benta",
    glossarySalesLineDef:
      "Isang produkto sa isang order: isang buong bilang na dami sa selling unit, may presyo kada unit, "
      + "at maaaring may decimal ang presyong iyon. Ang mga itlog sa likod nito ay dami × ang bilang ng "
      + "itlog ng unit. Kapag na-refresh ang order, matatapos ang pag-edit kung hindi na draft ang order o "
      + "wala na ang linya. Susunod sa bagong datos ang mga field na hindi mo binago. Kung may hindi ka pa "
      + "nai-save at nagbago ang dami o presyong natanggap, mananatili ang iyong mga inilagay at hindi muna "
      + "magagamit ang i-save. Piliin ang i-load muli ang linya upang palitan ang parehong field ng "
      + "pinakahuling natanggap na halaga. Hindi nito nakikita ang mga pagbabagong ginawa matapos ang "
      + "huling pagkuha ng datos.",

    glossaryConfirmOrderTerm: "Kumpirmahin (order)",
    glossaryConfirmOrderDef:
      "Ginagawang tunay na benta ang isang draft order at inilalaan ang stock. Ma-a-undo lang sa "
      + "pamamagitan ng pag-void.",

    glossaryVoidOrderTerm: "I-void (order)",
    glossaryVoidOrderDef:
      "Pag-undo ng isang maling kumpirmasyon — babalik ang stock sa eksaktong lote na pinagmulan nito. "
      + "Kailangan ng dahilan.",

    glossaryCancelOrderTerm: "Kanselahin (order)",
    glossaryCancelOrderDef: "Isara ang isang draft na hindi natuloy. Walang kinalaman na stock. Itinatago lang ng isara ang panel; piliin ang buksan para tingnan itong muli.",

    glossaryListPriceTerm: "Presyo sa listahan",
    glossaryListPriceDef:
      "Ang presyo ng produkto nang idagdag ang linya, na kinonbert sa unit ng linya at ni-round "
      + "pataas sa pinakamaliit na yunit ng pera, na iniingatan kasama ng linya para ang susunod na "
      + "pagbabago ng presyo ay hindi na muling isulat ang isang nakaraang order. Ang \"Walang presyo sa "
      + "listahan\" ay nangangahulugang walang presyong maikukumpara, at iyon ay isang naitalang "
      + "katotohanan. Ang linyang nakuha bago pa nagsimulang magtala ng presyo sa listahan ang sakahan ay "
      + "nagpapakita ng \"Hindi naitala ang presyo sa listahan\". Kulang na impormasyon iyon at hindi "
      + "sagot, kaya walang makapagsasabi kung may diskwento ang linya.",

    glossaryDiscountTerm: "Diskwento",
    glossaryDiscountDef:
      "Gaano kababa ang naibenta ng isang linya kumpara sa sarili nitong presyo sa listahan, ipinapakita "
      + "kada linya at itinototal para sa buong order, bilang halaga at porsyento ng halaga sa listahan ng "
      + "mga linyang mayroon nito. Ang order na may mga linya ngunit walang kahit isang linyang may presyo "
      + "sa listahan ay sinasabi ito sa halip na magbasang sero. Kapag lahat ng linyang iyon ay mas maaga "
      + "kaysa sa mga presyo sa listahan, sinasabi nitong mas maaga ang order kaysa sa pagtatalang iyon, at "
      + "sapat na ang isang linyang talagang walang presyo sa listahan para mapawalang-bisa iyon. Ang order "
      + "na walang anumang linya ay walang masusukat, kaya nakikita itong gitling sa listahan ng mga order, "
      + "na walang linya ng diskwento sa mismong order. Iba ito sa diskwentong maaaring ilagay ng "
      + "nagbebenta sa buong order. Ang Cluckwork ang kumakalkula nito para sa iyo. Hindi ito kailanman "
      + "inilalagay nang mano-mano.",

    glossaryDiscountReasonTerm: "Dahilan ng diskwento",
    glossaryDiscountReasonDef:
      "Kung bakit pinayagang maibenta ang order nang mas mababa sa presyo sa listahan: Malaking dami, "
      + "Sirang stock, Matagal nang kliyente, Aprubado ng manager, o Iba pa. Hinihingi ito kapag "
      + "kinukumpirma ang order na may linyang mas mababa sa presyo sa listahan, at doon lamang — ang "
      + "order na naibenta sa o higit sa presyo sa listahan ay hindi tumatanggap ng dahilan. Ang Iba pa "
      + "ay nangangailangan ng tala; ang iba ay tumatanggap nito kung nais mong idagdag. Ang order na "
      + "kinumpirma bago pa ito umiral ay walang dahilan, na ang ibig sabihin ay hindi ito naitala, "
      + "hindi na walang ibinigay na diskwento.",

    glossaryDiscountCeilingTerm: "Limitasyon ng diskwento",
    glossaryDiscountCeilingDef:
      "Ang pinakamalaking diskwento na maaaring ilagay ng isang user na Benta o Manggagawa sa isang linya "
      + "ng benta. Itinatakda ito ng isang Owner sa Mga setting ng bukid bilang Pinakamataas na diskwento. "
      + "Maaaring kumpirmahin ng isang Owner o Manager ang order na lalampas dito. Ang linyang lampas sa "
      + "limitasyon ay may markang Higit sa pinakamataas, at nananatiling naka-block ang Kumpirmahin ang "
      + "order hanggang mabago ang presyo ng linya o kumpirmahin ng isang Owner o Manager ang order nang "
      + "walang binabago. Walang limitasyon sa diskwento ang bukid na hindi nagtakda nito. Ang limitasyong "
      + "0 ay hindi katulad ng wala, dahil ibig sabihin nito ay walang maibibigay na diskwento.",

    glossaryAboveListTerm: "Higit sa presyo sa listahan",
    glossaryAboveListDef: "Isang linyang naibenta nang higit sa sarili nitong presyo sa listahan.",

    glossaryOutstandingTerm: "Nakabinbin",
    glossaryOutstandingDef:
      "Kung magkano pa ang utang ng isang nakumpirmang order, ibig sabihin ang kabuuan nito bawas ang "
      + "bawat bayad na hindi na-void. Ipinapakita ito ng listahan ng mga order sa sariling kolum nitong "
      + "Nakabinbin, at pinapaliit ng May nakabinbin lang ang listahan sa mga order na may utang pa, kaya "
      + "ang order na bahagyang nabayaran ay may nakabinbin pa rin. Ang order na tapos nang bayaran ay "
      + "nagsasabing Bayad na sa halip na zero. Ang mga order na draft, kanselado at na-void ay nagpapakita "
      + "ng gitling, dahil ang mga bayad ay para lang sa nakumpirmang order at kaya wala silang nakabinbin "
      + "na halaga. Ang pag-void ng isang bayad ay nagpapabalik ng nakabinbin na halaga. Ang mga user lang "
      + "na Benta, Manager at owner ang nakakakita ng kolum na ito.",

    glossaryEggsSoldTerm: "Naibentang itlog",
    glossaryEggsSoldDef:
      "Mga indibidwal na itlog na naibenta sa mga kumpirmadong order sa panahon — mga linya sa selling "
      + "units × ang eggs-per-unit factor nito, mga egg line lamang. Ipinapakita ng tab na Pera ng "
      + "pahina ng Ulat ang kabuuan katabi ng Kita, kasama ang paghahati ayon sa grado.",

    // #1298 — machine-drafted, pending native review (#182).
    glossaryFeedCostPerDozenTerm: "Gastos sa pakain kada dosena",
    glossaryFeedCostPerDozenDef:
      "Ang gastos ng pakain sa panahon kada nakolektang dosena (mga opisyal na itlog ÷ 12). Mga opisyal na "
      + "entry lamang — ang mga itlog na binibilang ng production report — at ang panahong walang itlog ay nagpapakita ng gitling. "
      + "Ang pakain mula sa lot na walang unit cost ay nagdaragdag ng zero, kaya maaaring mababa ang bilang. "
      + "Ipinapakita sa tab na Pera ng pahina ng Ulat.",

    // #1297 — machine-drafted, pending native review (#182).
    glossarySellablePctTerm: "Maibebenta %",
    glossarySellablePctDef:
      "Ang mga itlog ng panahon na naging stock — mga naibebentang na-grade sa kamay pati ang basag at "
      + "maruming itlog na tumugma sa isang grado — sa kabuuang itlog na nakolekta, × 100. Sumusunod ito "
      + "sa saleable setting ng mga gradong Basag at Marumi na nakuha sa pag-submit: ang pagpalit ng "
      + "checkbox ay hindi kailanman binabago ang nakaraang araw. Kasama ng Nasira %, 100 ang kabuuan ng "
      + "dalawa; ang panahong walang itlog ay nagpapakita ng gitling.",
    glossaryLossPctTerm: "Nasira %",
    glossaryLossPctDef:
      "Ang mga itlog ng panahon na hindi naging stock — basag, marumi at tapon, minus ang basag at "
      + "maruming itlog na tumugma sa isang grado — sa kabuuang itlog na nakolekta, × 100. Sumusunod ito "
      + "sa saleable setting ng mga gradong Basag at Marumi na nakuha sa pag-submit: ang pagpalit ng "
      + "checkbox ay hindi kailanman binabago ang nakaraang araw. Kasama ng Maibebenta %, 100 ang kabuuan "
      + "ng dalawa; ang panahong walang itlog ay nagpapakita ng gitling.",
    // #1299 round-1 review — ang entry ng Hen-day % column; ang termino ay ang
    // label ng column at binabanggit ito ng definition. Machine-drafted,
    // pending native review (#182).
    glossaryHenDayPctTerm: "Hen-day %",
    glossaryHenDayPctDef:
      "Mga itlog na nakolekta ÷ naitalang hen-day × 100 (spec §19.3, may amiyenda mula sa #780). Ang "
      + "hen-day ay isang ibon na buhay sa isang araw, binibilang mula sa bird ledger, at bawat paglipat "
      + "ay may epekto mula sa susunod na araw. Ang denominator ay binibilang lamang sa mga kawang "
      + "nagtala ng araw, kaya ang Hen-day % column ay nagpapakita ng gitling — hindi 0 — kapag walang "
      + "nag-tala. Ipinapakita ito ng ulat ng produksiyon kada araw at kada kawan (mga itlog ng bawat "
      + "kawan sa sarili nitong naitalang hen-day), at para sa buong panahon bilang itlog ng panahon ÷ "
      + "naitalang hen-day ng panahon — hindi average ng mga porsyento kada araw.",

    glossaryInventoryItemTerm: "Item sa imbentaryo",
    glossaryInventoryItemDef:
      "Isang catalog entry para sa isang bagay na nasa stock mo (feed, supplement…), na may fixed na unit "
      + "of measure.",

    glossaryInventoryLotTerm: "Lote ng imbentaryo",
    glossaryInventoryLotDef:
      "Isang natanggap na batch ng isang item, may sariling cost. On-hand = kabuuan ng mga lote.",

    glossaryInventoryMovementLedgerTerm: "Talaan ng galaw ng imbentaryo",
    glossaryInventoryMovementLedgerDef:
      "Ang append-only na trail ng bawat pagbabago sa stock ng feed/supply. Ang mga pagtatama ay bagong "
      + "row, hindi kailanman edit.",

    glossaryWaterUsageTerm: "Paggamit ng tubig",
    glossaryWaterUsageDef:
      "Ang ininom ng isang kawan sa isang araw — direktang dami o meter delta. Sa telepono, binubuksan ng Itala ang tubig ang form at binubuksan ng row ang detalye. Editable sa lugar; naka-fix ang kawan/petsa.",

    glossaryFeedUsageTerm: "Paggamit ng feed",
    glossaryFeedUsageDef:
      "Ang kinain ng isang kawan sa isang araw; ina-drain ang mga lote nang FIFO at tinatantiya ang cost mula rito. Sa telepono, binubuksan ng Itala ang pakain ang form at binubuksan ng row ang detalye.",

    glossaryExpenseTerm: "Gastos",
    glossaryExpenseDef: "Perang ginastos ng bukid. Kasama sa kabuuan ng panahon ang mga row na hindi pa na-load. Sa telepono, binubuksan ng Magdagdag ng gastos ang form at Pamahalaan ang mga kategorya; binubuksan ng row ang detalye at mga aksyon sa audit.",

    glossaryAdjustmentDiscardTerm: "Adjustment / Discard",
    glossaryAdjustmentDiscardDef:
      "Mga pagtatama sa stock laban sa isang lote, kailangan ng dahilan. Discard = write-off (spoilage).",

    glossaryConnectedAppTerm: "Nakakonektang app",
    glossaryConnectedAppDef:
      "Isang app mula sa labas, gaya ng AI assistant, na pinahintulutan ng isang tao sa bukid na kumilos para "
      + "sa kanya. Ang kaya lang nitong gawin ay ang kaya ng taong iyon. Pinapangalanan ng audit log ang tao, "
      + "idinadagdag ang app sa linya sa ilalim, at kayang ipakita lang ang mga aksyon sa pamamagitan ng mga "
      + "nakakonektang app. Nasa Mga nakakonektang app ang mga app na pinayagang kumilos bilang isang tao: sa Account ang sa iyo, at sa Setup ang sa buong bukid para sa Owner. Pinahihinto ng Idiskonekta ang app sa susunod nitong kahilingan, sa bawat koneksyong inaprubahan ng tao para dito. Nadidiskonekta ang lahat ng app ng isang tao kapag pinalitan o na-reset ang password niya, o binago ang email o role niya. Pinapatay silang lahat ng Payagan ang mga nakakonektang app sa pahinang Mga nakakonektang app ng Owner. Kumokonekta ang AI app sa address ng Cluckwork na sinusundan ng /mcp. Nananatiling draft ang mga araw-araw na tala nito hanggang isumite ng isang tao, o ng app na pinayagang magsumite. Agad na bumibilang ang paggamit ng pakain at tubig, pagbili at gastos na itinatala nito. Hindi nito kailanman nakikita ang free-text na note o nakasulat na dahilan.",
    glossaryRolesTerm: "Mga Tungkulin",
    glossaryRolesDef:
      "Admin (may-ari), Manager, Manggagawa, Benta, Read-only — tingnan ang \"Sino ang puwedeng gumawa ng "
      + "ano\". Nagtatala ang mga manggagawa; nagtatama at namamahala rin sa mga operational catalog ang "
      + "mga manager; namamahala ang mga may-ari sa Mga Setting ng Bukid, pagkakakilanlan ng bukid, at mga "
      + "user; hinahawakan ng benta ang mga order at bayad; nanonood lang ang read-only.",

    glossaryFlockScopingTerm: "Saklaw ng Kawan",
    glossaryFlockScopingDef:
      "Ang mga nababasa ng isang Manggagawa ay limitado sa mga itinalagang kawan nila at sa mga row ng "
      + "buong bukid. Walang limitasyon ang May-ari at Manager. Ang mga manggagawang walang row ng "
      + "pagtatalaga, o may row ng buong bukid, ay walang limitasyon rin. Ang detalye ng hindi itinalagang "
      + "kawan ay nagbabalik ng 404. Ang paggawa ng kawan ay laging para sa May-ari/Manager, anuman ang "
      + "saklaw.",

    glossaryLockedEntryTerm: "Naka-lock (entry)",
    glossaryLockedEntryDef:
      "Isang naisumiteng entry na mas matanda sa 7 araw — sarado sa mga karaniwang edit; gumagana pa rin "
      + "ang pag-adjust/void ng admin, maliban kung Naka-archive ang kawan o Naubos ito bago ang petsa ng "
      + "entry.",

    glossaryAdjustEntryTerm: "I-adjust (entry)",
    glossaryAdjustEntryDef:
      "Pagtatama ng admin sa isang naisumiteng entry. Dapat eksaktong tumugma ang mga naitamang grado sa "
      + "naitamang naibibentang bilang, ang parehong panuntunan na ginagamit ng Isumite — walang draft "
      + "state ang isang pagsasaayos na maiiwan itong bahagyang na-grade. Awtomatikong nagtutugma ang "
      + "stock at ang talaan ng ibon; hindi na magagalaw ang mga naibentang itlog; nananatiling nakikita "
      + "ang mga naunang value. Tinatanggihan kung Naka-archive ang kawan o Naubos ito bago ang petsa ng "
      + "entry.",

    glossaryVoidEntryTerm: "I-void (entry)",
    glossaryVoidEntryDef:
      "Pag-undo ng admin sa buong naisumiteng entry — nauubusan ang mga lote, nire-reverse ang mga "
      + "kamatayan, at nananatiling Na-void ang entry. Tinatanggihan kapag naibenta na ang mga itlog nito, "
      + "o kung Naka-archive ang kawan o Naubos ito bago ang petsa ng entry.",

    glossaryFarmSettingsTerm: "Mga Setting ng Bukid",
    glossaryFarmSettingsDef:
      "Ang pangalan ng bukid, time zone, locale, currency, at unit system, kasama ang opsyonal na unang "
      + "araw ng linggo at mga format ng petsa/oras — pinipili mula sa dropdown ng mga preset, o "
      + "ini-type bilang custom na .NET format string. Mga may-ari lang ang nagbubukas at nag-e-edit ng "
      + "Setup → Mga Setting ng Bukid. Binabasa ng bawat naka-authenticate na role ang formatting at "
      + "branding values mula sa farm account response.",

    glossaryCurrencyLockTerm: "Currency lock",
    glossaryCurrencyLockDef:
      "Hindi na ma-e-edit ang currency ng bukid sa sandaling may magtala ng halaga dito: isang benta, "
      + "isang bayad, isang gastos, isang produktong may presyo, o pera na ginastos sa feed. Ipinapakita ng "
      + "field na naka-lock ito kasama ang dahilan. Wala nang muling pinepresyuhan ang anumang naitala na.",

    glossaryFarmLogoTerm: "Logo ng Bukid",
    glossaryFarmLogoDef:
      "Ang sarili mong larawan sa halip ng Cluckwork mark sa sidebar, ina-upload mula sa Mga Setting ng "
      + "Bukid. PNG, JPEG, o WebP (2 MB bilang default), still images lang; mas mabasa ang simpleng mark o "
      + "malawak na wordmark sa sukat na iyon, samantalang ang detalyadong larawan ay para sa banner ng "
      + "bukid. Naka-store bilang muling ginawang kopya na tinanggalan ng detalye ng camera at lokasyon.",

    glossaryFarmBannerTerm: "Banner ng Bukid",
    glossaryFarmBannerDef:
      "Pangalawa, independiyenteng larawan na ipinapakita nang buong-laki sa isang splash screen kaagad "
      + "pagkatapos mag-log in, isang beses kada session. Hiwalay ito sa logo ng bukid sa itaas, at "
      + "puwedeng magkaroon ang isang bukid ng logo, banner, pareho, o wala. Parehong panuntunan ng still "
      + "image na PNG/JPEG/WebP, may sarili itong mas malaking limitasyon sa laki (5 MB bilang default), "
      + "ina-upload mula sa Mga Setting ng Bukid. Ang device na nagpapakita nito ay nag-ka-cache ng larawan "
      + "pagkatapos ng splash screen na iyon, kaya sa susunod na pagbisita puwede rin itong lumabas sa "
      + "sign-in screen bago pa maglagay ng password, pero habang pinangalanan ng field na Code ng Bukid "
      + "ang parehong bukid na iyon. Ang pag-type o pagpili ng ibang code ay agad itong nagtatago, at ang "
      + "link na pangalan lang ng Code ng Bukid ay hindi kailanman nagpapakita ng banner nito. Kapag ang "
      + "isang Code ng Bukid ay na-reassign sa ibang bukid, ang device na naka-cache na ng banner ng dating "
      + "may-ari nito ay puwede pa ring magpakita nito nang maikli, hanggang kumpirmahin ng susunod na "
      + "pag-sign-in sa device na iyon kung aling bukid na ngayon ang may-ari ng code. Isang lumang larawan "
      + "iyon sa device na mayroon na rito, hindi bagong pagsisiwalat.",

    glossaryFarmPaletteTerm: "Paleta ng Bukid",
    glossaryFarmPaletteDef:
      "Ang accent color para sa buong bukid, pinipili ng isang Owner sa Mga Setting ng Bukid. Hiwalay ito "
      + "sa sariling setting ng light/night mode ng bawat tao. Makikita muna ang napiling paleta sa buong "
      + "app ng Owner hanggang sa i-save o balewalain ito."
      + " Naaalala ito bawat bukid sa bawat device, kaya maaari itong lumabas sa sign-in screen bago "
      + "mag-sign in ang sinuman; ang device na nakakaalala ng ilang bukid ay nagpapakita ng default "
      + "hanggang sa mag-sign in.",

    glossaryUiLanguageTerm: "Wika ng UI",
    glossaryUiLanguageDef:
      "Ang wikang ipinapakita sa interface, kada user — English, Español, o Tagalog — pinipili mula sa "
      + "Account → Preferences. Ang English ang fallback para sa anumang screen na hindi pa naisasalin, "
      + "kahit anong wika ang pinili mo. Dina-download ng device ang isang wika sa unang pagpalit dito, "
      + "kaya kailangan ng koneksyon sa unang pagpalit na iyon.",

    // #356 — appended last so it doesn't reshuffle the rows above.
    // (machine-drafted, pending native review)
    glossaryDisabledUserTerm: "Na-disable na user",
    glossaryDisabledUserDef:
      "Binawi ang access, hindi pagbura. Hindi makaka-sign in, makaka-refresh, o makakakuha ng step-up "
      + "grant ang isang na-disable na user, at natatapos ang bawat bukas niyang session sa susunod nitong "
      + "request. Ibinabalik ng muling pag-enable ang sign-in pero hindi ang mga lumang session na iyon — "
      + "kahit anong ibinigay bago ang pag-disable ay hindi na kailanman gagana. Hindi puwedeng i-disable "
      + "ang huling aktibong Admin (may-ari) ng account, at walang puwedeng mag-disable sa sarili niya.",

    // #1277
    glossaryTwoFactorAuthTerm: "Two-factor authentication",
    glossaryTwoFactorAuthDef:
      "Pag-sign in gamit ang iyong password at pangalawang patunay mula sa iyong phone: isang code mula sa "
      + "iyong authenticator app, o isang recovery code kung wala ang phone. I-on ito sa Account › Seguridad, "
      + "gamit ang I-set up. Kapag in-on ito, masa-sign out ang iba mo pang device at mga connected app."
      + " Kailangang mag-set up ng passkey (kapag magagamit ang mga passkey) o two-factor authentication ang bawat Owner bago ang deadline na ipinapakita ng Dashboard at ng screen na Account (binabanggit lang ng banner ang passkey kapag magagamit ito, at binubuksan ng I-set up ang Account › Seguridad kapag naka-on ang mga passkey, o ang setup ng app nang direkta kapag naka-off ang mga passkey). Pagkalipas nito, ang setup screen na Protektahan ang iyong account lang ang ipapakita ng Cluckwork hanggang ma-set up ang alinman.",
    glossaryAuthenticatorAppTerm: "Authenticator app",
    glossaryAuthenticatorAppDef:
      "Ang app sa iyong phone na nagpapakita ng bagong 6-digit na code bawat 30 segundo. Lumalabas dito ang "
      + "Cluckwork kasama ang pangalan ng iyong farm at ang iyong email.",
    glossaryAuthenticatorCodeTerm: "Authenticator code",
    glossaryAuthenticatorCodeDef:
      "Ang 6-digit na code na ipinapakita ng iyong authenticator app para sa Cluckwork. Isang beses lang "
      + "gumagana ang bawat isa, kaya pagkatapos ng pagtanggi, hintayin ang susunod.",
    glossaryRecoveryCodeTerm: "Recovery code",
    glossaryRecoveryCodeDef:
      "Isa sa sampung code na isang beses mong makukuha, kapag in-on mo ang two-factor authentication, para sa "
      + "oras na hindi mo magamit ang iyong phone. Isang beses gumagana ang bawat isa. Ipinapakita ng Account › "
      + "Seguridad kung ilan ang natitira, at pinapalitan ng Gumawa ulit ang buong set.",
    glossaryTurnOffTwoFactorTerm: "I-off ang two-factor authentication",
    glossaryTurnOffTwoFactorDef:
      "Pag-alis ng sarili mong authenticator app, gamit ang I-off sa Account › Seguridad. Hihinto sa paggana "
      + "ang iyong authenticator app at mga recovery code, masa-sign out ang iba mo pang device at mga connected "
      + "app, at password lang ang gagamitin mo sa pag-sign in maliban kung may passkey ka pa. Para sa sinumang "
      + "may passkey, nakatago ang I-off kung saan hindi magagamit ang mga passkey sa web address na ito, dahil "
      + "ang authenticator app lang ang pangalawang hakbang na gumagana rito. Habang naka-on ang kinakailangan "
      + "para sa Owner, hindi ito puwedeng i-off ng Owner na walang passkey; puwede itong i-off ng Owner na may "
      + "passkey kung saan magagamit ang mga ito rito.",

    glossaryPasskeyTerm: "Passkey",
    glossaryPasskeyDef:
      "Isang paraan para patunayang ikaw ito gamit ang iyong phone o computer: sinusuri nito ang iyong fingerprint, "
      + "mukha o PIN, tapos pinapatunayan na hawak nito ang key na ginawa para sa iyong account. Tulad ng "
      + "authenticator app, isa itong second factor at nakakatugon sa kinakailangan para sa Owner. Kung saan "
      + "naka-on ang mga passkey sa web address na ito, sapat ang passkey lang para mag-sign in kahit blangko ang "
      + "code ng bukid, tinatapos nito ang ikalawang hakbang pagkatapos ng password, at kinukumpirma nito ang mga "
      + "step-up na aksyon at pagpapalit ng password. Magdagdag ng hanggang lima sa Account › Seguridad, o mula sa "
      + "minsang mungkahi na ipinapakita sa browser na ito pagkatapos mag-sign in gamit ang password kapag wala "
      + "kang passkey (nilalaktawan para sa Owner na nakakakita na ng abiso para sa Owner). Gumagana "
      + "lang ang passkey sa web address kung saan ito ginawa. Kung saan naka-off ang mga passkey, ipinapakita ng "
      + "Account › Seguridad ang mga passkey mo na may Alisin lang, at ang user na passkey lang ang mayroon ay "
      + "makakakita ng babala na naka-disable ang button ng kumpirmasyon kung saan hindi magagamit ang passkey. "
      + "Habang naka-on ang kinakailangan para sa Owner, hindi puwedeng alisin ng Owner ang huli niyang passkey "
      + "kung wala siyang authenticator app; puwede pa ring alisin ng ibang Owner ang mga passkey ng isang Owner "
      + "sa screen na Mga User, hiwalay sa pag-reset ng two-factor authentication.",
    glossaryResetTwoFactorTerm: "Pag-reset ng two-factor authentication",
    glossaryResetTwoFactorDef:
      "Inaalis ng isang Owner ang two-factor authentication ng ibang user para ma-set up niya ito ulit, "
      + "halimbawa pagkatapos mawala ang kanyang telepono. Hihinto sa paggana ang kanyang authenticator app at "
      + "mga recovery code, at matatapos ang lahat ng kanyang session at nakakonektang app. Password lang ang "
      + "hihingin sa susunod niyang pag-sign in maliban kung may passkey pa siya (hiwalay na aksyon ang pag-alis "
      + "ng mga passkey). Walang puwedeng mag-reset ng sa kanya mismo.",

    glossaryRepoNote:
      "Nasa <code>specs/product/GLOSSARY.md</code> ng repository ang kumpletong mga depinisyon sa "
      + "spec-language.",
  },
} as const;
