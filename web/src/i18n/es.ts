// MACHINE-DRAFTED translation, PENDING NATIVE-SPEAKER REVIEW (#182 / epic #15). Keys mirror en.ts exactly.
//
// Translator note: UI screen/label names referenced in prose (e.g. "(Customers
// page)" in sales.addCustomerFirst) are kept in English, matching the actual
// on-screen label, until that screen itself is externalized to the catalog (#182).
export const es = {
  common: {
    swipeColumns: "Deslice las columnas ↔",
    swipeColumnsScrollRows: "Deslice las columnas ↔ · Desplace las filas ↕",
    inspectorEmptyPrompt: "Seleccione una fila para ver los detalles",
    inspectorLabel: "Detalles de {{entity}}",
    whatDoesTermMean: "¿Qué significa “{{term}}”?",
    "recordHistory.createdBy": "Creado por {{email}} el {{at}}",
    "recordHistory.lastChangedBy": "Última modificación por {{email}} el {{at}}",
    "recordHistory.submittedAt": "Enviado el {{at}}",
    "recordHistory.confirmedAt": "Confirmado el {{at}}",
    "recordHistory.viewHistoryLink": "Historial de auditoría",
    "recordHistory.viewAdjustmentHistoryLink": "Historial de ajustes",
    recordHistoryHeader: "Historial",
    "relativeTime.today": "Hoy",
    "relativeTime.yesterday": "Ayer",
    "relativeTime.daysAgo": "Hace {{count}} días",
    "relativeTime.weeksAgo": "Hace {{count}} semanas",
    "relativeTime.weeksAgo_one": "Hace {{count}} semana",
    "relativeTime.monthsAgo": "Hace {{count}} meses",
    "relativeTime.monthsAgo_one": "Hace {{count}} mes",
    cancel: "Cancelar",
    save: "Guardar",
    close: "Cerrar",
    delete: "Eliminar",
    edit: "Editar",
    add: "Agregar",
    confirm: "Confirmar",
    loading: "Cargando…",
    working: "Procesando…",
    workingHint:
      "Un botón con un indicador giratorio significa que el guardado sigue en curso — volver a pulsarlo no registrará lo mismo dos veces.",
    retry: "reintentar",
    required: "Requerido",
    optional: "Opcional",
    actions: "Acciones",
    search: "Buscar",
    all: "Todos",
    none: "Ninguno",
    yes: "Sí",
    no: "No",
    clearFiltersButton: "Borrar filtros",
  },
  auth: {
    loginNextHeading: "Siguiente: aprobar {{app}}",
    loginNextHeadingUnnamed: "Siguiente: aprobar una aplicación",
    loginNextHeadingVerified: "Siguiente: aprobar {{app}} de {{domain}}",
    loginNextBody: "Después de iniciar sesión, verá lo que pide y decidirá si lo permite.",
    title: "Cluckwork",
    shellEyebrow: "Gestión de granjas avícolas",
    shellTagline: "Registro diario · Existencias · Ventas",
    loginShellFooter: "El código de granja identifica la granja en la que está iniciando sesión.",
    setPasswordShellFooter: "Establezca su contraseña antes de entrar a la granja.",
    // machine-drafted (#532) — pending native review.
    farmCode: "Código de granja",
    recentFarms: "Granjas recientes",
    // #587 (machine-drafted, pending native review) — the control per entry and its confirmation dialog.
    forgetFarm: "Olvidar {{farmCode}}",
    forgetFarmTitle: "¿Olvidar {{farmCode}}?",
    forgetFarmBody:
      "Esto elimina {{farmCode}} de las granjas recientes en este dispositivo. No cambia su cuenta ni otras preferencias del dispositivo.",
    forgetFarmConfirm: "Olvidar granja",
    farmFromLink: "Iniciando sesión en la granja: {{farmCode}}",
    unknownFarmCode: "No se reconoce ese código de granja. Verifíquelo e inténtelo de nuevo.",
    farmSuspended: "Esta granja está suspendida. Contacte a su administrador.",
    email: "Correo electrónico",
    password: "Contraseña",
    signIn: "Iniciar sesión",
    signingIn: "Iniciando sesión…",
    secondFactorTitle: "Ingrese su código de autenticación",
    secondFactorIntro:
      "Abra la aplicación de autenticación en su teléfono e ingrese el código de 6 dígitos que muestra para Cluckwork. Sin su teléfono, ingrese uno de sus códigos de recuperación.",
    secondFactorCode: "Código de autenticación o código de recuperación",
    secondFactorSubmit: "Verificar",
    secondFactorVerifying: "Verificando…",
    secondFactorBack: "Volver al inicio de sesión",
    // #1285 — inicio de sesión con llave de acceso y la llave en el segundo paso.
    farmCodeHint: "Obligatorio con su contraseña.",
    passkeySignIn: "Iniciar sesión con una llave de acceso",
    passkeyFarmCodeOptional: "Puede dejar el código de granja en blanco si usa una llave de acceso.",
    passkeySignInCancelled: "Se canceló el inicio de sesión con la llave de acceso. Inténtelo de nuevo o use su contraseña.",
    passkeyLimited_one:
      "Demasiadas solicitudes de llave de acceso desde esta red. Inténtelo de nuevo en {{count}} minuto o use su contraseña.",
    passkeyLimited_other:
      "Demasiadas solicitudes de llave de acceso desde esta red. Inténtelo de nuevo en {{count}} minutos o use su contraseña.",
    passkeySecondTitle: "Verifique su inicio de sesión",
    passkeySecondIntro: "Use una llave de acceso para terminar de iniciar sesión.",
    passkeySecondConfirmed: "{{farm}} · Contraseña confirmada",
    passkeySecondSubmit: "Usar una llave de acceso",
    passkeySecondUseCode: "Usar un código de autenticación",
    passkeySecondOnly: "No tiene una aplicación de autenticación configurada. Su contraseña sola no basta para iniciar sesión.",
    passkeySecondOff:
      "Las llaves de acceso están desactivadas en esta dirección web y su cuenta no tiene aplicación de autenticación. Pida a un Propietario de su granja que quite sus llaves de acceso y luego inicie sesión con su contraseña.",
    passkeySecondCancelled: "Se canceló la comprobación con la llave de acceso. Inténtelo de nuevo.",
    passkeySecondIpHost: "Las llaves de acceso no funcionan en una dirección IP. Abra Cluckwork en la dirección web de su granja para usar su llave de acceso.",
    passkeyRenewing: "Obteniendo una nueva solicitud de llave de acceso…",
    passkeySecondUnsupported: "Este navegador no puede usar llaves de acceso. Use otro navegador o dispositivo.",
    passkeyBrowserFailed: "Este navegador o dispositivo no pudo usar la llave de acceso. Inténtelo de nuevo o use otra forma de iniciar sesión.",
    passkeyStepUpBrowserFailed: "Este navegador o dispositivo no pudo usar la llave de acceso. Inténtelo de nuevo.",
    passkeyStepUpIntro: "Use su llave de acceso para confirmar esta acción.",
    passkeyStepUpUsePasswordCode: "Usar contraseña y código de autenticación",
    passkeyStepUpOnly: "No tiene una aplicación de autenticación configurada. Su contraseña sola no puede confirmar esta acción.",
    passkeyStepUpCancelled: "Se canceló la comprobación con la llave de acceso. No se cambió nada.",
    passkeyStepUpOff:
      "Las llaves de acceso están desactivadas en esta dirección web y su cuenta no tiene aplicación de autenticación. Abra Cluckwork en una dirección web donde las llaves de acceso estén activadas, o pida a un Propietario que quite sus llaves de acceso.",
    // #1444 — sugerencia única de llave de acceso después de iniciar sesión con contraseña.
    passkeySuggestionTitle: "Inicie sesión más rápido con una llave de acceso",
    passkeySuggestionBody: "Use su huella, su cara o el PIN del dispositivo en lugar de escribir su contraseña.",
    passkeySuggestionFallback: "Aún puede usar su contraseña.",
    passkeySuggestionFallbackWithApp: "Aún puede usar su contraseña con un código de autenticación.",
    passkeySuggestionCreate: "Crear llave de acceso",
    passkeySuggestionNotNow: "Ahora no",
    passkeySuggestionShellFooter: "Puede añadir una llave de acceso en cualquier momento en Cuenta › Seguridad.",
    secondFactorIncorrect:
      "Ese código no funcionó. Si acaba de usarlo, espere al siguiente.",
    secondFactorClockHint:
      "¿Sigue sin funcionar? Compruebe que su teléfono ajusta la hora automáticamente.",
    secondFactorKeyUnavailable:
      "Ahora no se pueden comprobar los códigos de autenticación de esta cuenta. Ingrese uno de sus códigos de recuperación.",
    secondFactorExpired: "Su inicio de sesión caducó. Inicie sesión de nuevo.",
    secondFactorThrottled:
      "Demasiados códigos de autenticación incorrectos para esta cuenta. Use un código de recuperación o inténtelo más tarde.",
    secondFactorThrottledMinutes_one:
      "Demasiados códigos de autenticación incorrectos para esta cuenta. Use un código de recuperación o inténtelo de nuevo en {{count}} minuto.",
    secondFactorThrottledMinutes_other:
      "Demasiados códigos de autenticación incorrectos para esta cuenta. Use un código de recuperación o inténtelo de nuevo en {{count}} minutos.",
    secondFactorThrottledHours_one:
      "Demasiados códigos de autenticación incorrectos para esta cuenta. Use un código de recuperación o inténtelo de nuevo en {{count}} hora.",
    secondFactorThrottledHours_other:
      "Demasiados códigos de autenticación incorrectos para esta cuenta. Use un código de recuperación o inténtelo de nuevo en {{count}} horas.",
    secondFactorRequired: "Ingrese el código de su aplicación de autenticación o un código de recuperación.",
    stepUpRetry: "No se completó. Espere el siguiente código de su aplicación de autenticación e inténtelo de nuevo.",
    invalidCredentials: "Correo electrónico o contraseña inválidos.",
    credentialsSuperseded: "Sus credenciales cambiaron. Inicie sesión de nuevo.",
    accountDisabled: "Su cuenta ha sido deshabilitada.",
    // #532 — per-farm refresh cookie: several farms hold sessions in this
    // browser. Machine-drafted (#182) — pending native review.
    farmSelectionRequired:
      "Este navegador mantiene sesiones de varias granjas. Elija una granja e inicie sesión.",
    tooManyAttempts:
      "Demasiados intentos de inicio de sesión. Espere unos minutos y vuelva a intentarlo.",
    apiDown: "No se pudo iniciar sesión. ¿Está la API en ejecución?",
    // machine-drafted (#182) — pending native review.
    credentialsTooLong: "Eso es demasiado largo — revise su correo electrónico y contraseña.",
    noAdminYet:
      "Todavía no hay administrador. Esta granja no ha completado la "
      + "configuración inicial, así que no hay una cuenta de administrador con "
      + "la que iniciar sesión.",
    noAdminYetHint:
      "Pida a quien configuró este servidor que cree el primer administrador. "
      + "Los pasos de configuración están en el README del proyecto.",
    // machine-drafted (#283) — pending native review.
    setPasswordHeading: "Establezca su contraseña",
    setPasswordHint:
      "Este es su primer inicio de sesión. Establezca una nueva contraseña para "
      + "continuar — la contraseña temporal no volverá a funcionar después de esto.",
    temporaryPasswordLabel: "Contraseña temporal",
    setPasswordNewLabel: "Nueva contraseña (mín. {{min}} caracteres)",
    setPasswordConfirmLabel: "Confirmar nueva contraseña",
    setPasswordButton: "Establecer contraseña",
    setPasswordSubmitting: "Estableciendo contraseña…",
    setPasswordSignOut: "Cerrar sesión",
    setPasswordMismatchError: "Las nuevas contraseñas no coinciden.",
    setPasswordTooShortError: "La nueva contraseña debe tener al menos {{min}} caracteres.",
  },
  connect: {
    title: "¿Dejar que {{app}} actúe como usted?",
    titleMore: "¿Dejar que {{app}} haga más?",
    titleReconnect: "¿Volver a conectar {{app}}?",
    unnamedApp: "Una aplicación sin nombre",
    unverified: "Aplicación no verificada",
    verifiedDomain: "Dominio verificado: {{domain}}",
    signedInAs: "Sesión iniciada como",
    returnsHere: "Vuelve a este equipo",
    returnsTo: "Vuelve a {{host}}",
    scopesLabel: "Pide",
    scopeRead: "Leer datos de la granja",
    scopeReadLine: "Lotes, existencias, registros y ventas",
    scopeWrite: "Anotar registros diarios",
    scopeSubmit: "Enviar registros diarios",
    scopeSubmitLine: "Pasa los huevos del día a existencias",
    scopeOperations: "Anotar operaciones de la granja",
    scopeOperationsLine: "Uso de alimento, uso de agua y compras de inventario",
    scopeExpenses: "Anotar gastos",
    scopeBlocked: "Su rol no lo permite",
    scopeNew: "Nuevo",
    scopeHad: "Ya permitido",
    chooseScopes: "Desmarque los permisos que no quiera permitir.",
    noSelection: "No hay nada marcado. Elija {{cancel}} para volver a la aplicación sin conectarla.",
    acts: "Actúa como usted, solo con su acceso",
    roleSr: "Su rol:",
    password: "Su contraseña actual",
    allow: "Permitir",
    cancel: "Cancelar",
    wrongPassword: "Contraseña incorrecta. No se conectó nada.",
    tooManyAttempts: "Demasiados intentos. Espere unos minutos y vuelva a intentarlo.",
    failed: "Algo salió mal y no se conectó nada. Vuelva a intentarlo.",
    undo: "Las conexiones que permitió antes conservan su acceso hasta que elija Desconectar en Cuenta › Aplicaciones conectadas.",
    details: "Detalles",
    detailsActs: "Actúa como usted, así que nunca puede hacer más que usted.",
    detailsReadAll: "Puede leer los datos de la granja de todos los lotes.",
    detailsReadSome: "Solo puede leer los datos de la granja de los lotes que tiene asignados: {{flocks}}.",
    detailsWriteAll: "Puede anotar para cualquier lote.",
    detailsWriteSome: "Solo puede anotar para los lotes que tiene asignados: {{flocks}}.",
    detailsPurchases: "Las compras de inventario no dependen de un lote: se suman al inventario de toda la granja.",
    detailsAtOnce: "{{permissions}}: lo que anote cuenta al instante, igual que en Cluckwork. Un Administrador o Gerente lo corrige en Cluckwork.",
    detailsName: "{{app}} eligió su propio nombre. Cluckwork no lo comprueba, así que permítala solo si acaba de empezar a conectar {{app}}.",
    detailsNameVerified: "Cluckwork obtuvo los datos de esta aplicación directamente de {{url}}, así que vienen de quien controla esa dirección en {{domain}}. El nombre {{app}} sigue siendo elección de la aplicación, así que permítala solo si acaba de empezar a conectar {{app}}.",
    detailsReturnHere: "Después, su navegador vuelve a {{host}}, una dirección de este equipo.",
    detailsReturnTo: "Después, su navegador va a {{host}}.",
    detailsLoopbackVerified: "{{domain}} no puede garantizar qué programa de este equipo la recibe.",
    detailsScopes: "Leer incluye lotes, existencias, registros diarios, clientes, pedidos y pagos.",
    notYou: "¿No es usted? Cerrar sesión",
    refusedTitle: "No hay nada que aprobar",
    offTitle: "Las aplicaciones conectadas están desactivadas",
    offBody: "Esta granja no permite aplicaciones conectadas. Pídaselo a un propietario.",
    refusedBody: "Esta solicitud venció o no es válida, así que no se conectó nada. Empiece de nuevo desde la aplicación.",
    refusedButton: "Ir a Cluckwork",
    loading: "Cargando la solicitud…",
    leaving: "Volviendo a la aplicación…",
  },
  account: {
    eyebrow: "Preferencias personales",
    preferences: "Preferencias",
    language: "Idioma",
    languageHint: "El idioma en que se muestra la interfaz, solo para usted.",
    languageNeedsConnection: "{{language}} todavía no está en este dispositivo. Conéctese a internet una vez para cambiar a este idioma.",
    languageSavedReload: "{{language}} quedó guardado para usted, pero esta página no pudo cargarlo. Seleccione Recargar para cambiar a este idioma.",
    languageReload: "Recargar",
    languageSaveFailed: "No se pudo guardar {{language}}. Revise su conexión y seleccione Reintentar.",
    languageTryAgain: "Reintentar",
    stepperUnit: "Unidad de conteo de la entrada diaria",
    stepperUnitHint:
      "Cuánto cuentan los botones +/− de la entrada diaria, solo para usted — elija una "
      + "unidad de empaque como Tray para contar por bandeja en lugar de por huevo, o siga "
      + "el valor predeterminado de la granja.",
    stepperUnitFarmDefaultOption: "Predeterminado de la granja ({{unit}})",
    stepperUnitSaveFailed: "No se pudo guardar — su unidad de conteo no cambió.",

    // machine-drafted (#182) — pending native review. Task 25 (B4): the rest
    // of AccountPage. Keys mirror en.ts exactly, including {{role}}/{{min}}
    // placeholders and the <strong> tag in roleLine.
    heading: "Cuenta",
    roleLine: "Ha iniciado sesión con el rol de <strong>{{role}}</strong>.",
    changePasswordHeading: "Cambiar contraseña",
    changePasswordHint:
      "Al cambiar su contraseña se cerrará la sesión en todos los demás "
      + "dispositivos — este dispositivo seguirá con la sesión iniciada.",
    currentPasswordLabel: "Contraseña actual",
    newPasswordLabel: "Nueva contraseña (mín. {{min}} caracteres)",
    confirmPasswordLabel: "Confirmar nueva contraseña",
    changePasswordButton: "Cambiar contraseña",
    passwordMismatchError: "Las nuevas contraseñas no coinciden.",
    passwordTooShortError: "La nueva contraseña debe tener al menos {{min}} caracteres.",
    passwordChangedMessage: "Contraseña cambiada. Se cerró la sesión en los demás dispositivos.",
    changePasswordPasskeyHint: "Confirmará con su llave de acceso.",

    // #1277 — la sección Seguridad: la autenticación en dos pasos del usuario.
    securityHeading: "Seguridad",
    twoFactorHeading: "Autenticación en dos pasos",
    twoFactorHint: "Agregue un código de su aplicación de autenticación al iniciar sesión.",
    twoFactorOn: "Activada",
    twoFactorOff: "Desactivada",
    twoFactorOffHint: "Inicia sesión solo con su contraseña.",
    setUpButton: "Configurar",
    statusLoadFailed: "No se pudo cargar su autenticación en dos pasos.",
    statusRetry: "Intentar de nuevo",
    recoveryCodesHeading: "Códigos de recuperación",
    recoveryCodesLeft_one: "Queda {{count}} código",
    recoveryCodesLeft_other: "Quedan {{count}} códigos",
    recoveryCodesCaption: "Cada código funciona una vez si no puede usar su aplicación de autenticación.",
    recoveryCodesLow_one: "Le queda {{count}} código de recuperación. Guarde un nuevo juego antes de necesitarlo.",
    recoveryCodesLow_other: "Le quedan {{count}} códigos de recuperación. Guarde un nuevo juego antes de necesitarlo.",
    regenerateButton: "Regenerar",
    replaceHint: "¿Teléfono nuevo? Pase Cluckwork a su aplicación de autenticación.",
    replaceButton: "Reemplazar aplicación de autenticación",
    turnOffHint: "Quite el código adicional al iniciar sesión.",
    turnOffButton: "Desactivar",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication:
    // the setup screen past the deadline, the deadline banner, and Turn off while required.
    ownerProtectHeading: "Proteger su cuenta",
    requiredBody: "Todo propietario debe usar la autenticación en dos pasos. Configúrela ahora para seguir usando Cluckwork. Necesita su contraseña y una aplicación de autenticación en su teléfono.",
    requiredBodyWithPasskey: "Todo propietario debe configurar una llave de acceso o la autenticación en dos pasos. Configure una ahora para seguir usando Cluckwork.",
    ownerPasskeyHeading: "Llave de acceso",
    ownerPasskeyHint: "Use su huella, su cara o el PIN del dispositivo.",
    ownerSetUpPasskeyButton: "Configurar una llave de acceso",
    ownerAppHint: "Use códigos de una aplicación de autenticación.",
    ownerSetUpAppButton: "Configurar la autenticación en dos pasos",
    ownerEitherOptionCaption: "Cualquiera de las dos opciones cumple el requisito. Puede configurar ambas.",
    requiredSignOut: "Cerrar sesión",
    deadlineBanner: "Todo propietario debe usar la autenticación en dos pasos. Configúrela a más tardar el {{deadline}}.",
    deadlineBannerWithPasskey: "Todo propietario debe configurar una llave de acceso o la autenticación en dos pasos. Configúrela a más tardar el {{deadline}}.",
    turnOffRequired: "No puede desactivar su último factor. Configure primero una llave de acceso.",
    turnOffRequiredNoPasskey: "Todo propietario debe mantener activada la autenticación en dos pasos, así que no puede desactivarla.",
    turnOffRequiredPasskeysOff: "No se pueden usar llaves de acceso en esta dirección web, por lo que la aplicación de autenticación es el único segundo factor que funciona aquí y no se puede desactivar.",
    turnOffHintWithPasskeys: "Sus llaves de acceso seguirán disponibles después de desactivar la autenticación en dos pasos.",
    setUpTitle: "Configurar la autenticación en dos pasos",
    setUpBody: "Agregará Cluckwork a una aplicación de autenticación en su teléfono y luego confirmará un código de ella.",
    replaceTitle: "¿Reemplazar su aplicación de autenticación?",
    replaceBody: "Su aplicación de autenticación actual sigue funcionando hasta que confirme un código de la nueva.",
    regenerateTitle: "¿Regenerar los códigos de recuperación?",
    regenerateBody: "El nuevo juego reemplaza todos los códigos que guardó antes. Guarde los nuevos códigos después de este paso.",
    turnOffTitle: "¿Desactivar la autenticación en dos pasos?",
    turnOffBody: "Iniciará sesión solo con su contraseña. Sus otros dispositivos y aplicaciones conectadas tendrán que iniciar sesión de nuevo.",
    turnOffBodyWithPasskeys: "Sus llaves de acceso seguirán funcionando y ya no se le pedirá un código de autenticación. Sus otros dispositivos y aplicaciones conectadas tendrán que iniciar sesión de nuevo.",
    proofHintPassword: "Ingrese su contraseña para confirmar este cambio.",
    proofHint: "Ingrese su contraseña y un código de su aplicación de autenticación, o un código de recuperación, para confirmar este cambio.",
    continueButton: "Continuar",
    flowEyebrow: "Cuenta / Seguridad",
    enrolHeading: "Configurar la autenticación en dos pasos",
    replaceHeading: "Reemplazar su aplicación de autenticación",
    scanHeading: "Agregar Cluckwork",
    scanHint: "Abra su aplicación de autenticación y escanee este código QR.",
    qrLabel: "Código QR para agregar Cluckwork a su aplicación de autenticación",
    cannotScan: "¿No puede escanear el código QR?",
    keyHint: "En su aplicación de autenticación, agregue una clave de configuración para Cluckwork.",
    copyKeyButton: "Copiar clave",
    keyCopied: "Clave copiada.",
    openInAppLink: "Abrir en su aplicación de autenticación",
    confirmHeading: "Confirmar un código",
    confirmHint: "Ingrese el código de Cluckwork que muestra su aplicación de autenticación.",
    codeLabel: "Código de autenticación",
    signOutWarning: "Sus otros dispositivos y aplicaciones conectadas tendrán que iniciar sesión de nuevo.",
    confirmButton: "Confirmar código",
    codeIncorrect: "Ese código no funcionó. Pruebe el siguiente código de su aplicación.",
    codeIncorrectAttempts_one: "Ese código no funcionó. Pruebe el siguiente código de su aplicación. Queda {{count}} intento.",
    codeIncorrectAttempts_other: "Ese código no funcionó. Pruebe el siguiente código de su aplicación. Quedan {{count}} intentos.",
    setUpExpired: "Esta configuración caducó. Empiece de nuevo para obtener un código QR nuevo.",
    setUpSessionChanged: "Su inicio de sesión cambió, así que esta configuración terminó. Empiece de nuevo para obtener un código QR nuevo.",
    setUpTooManyAttempts: "Demasiados códigos incorrectos. Empiece de nuevo para obtener un código QR nuevo.",
    startAgainButton: "Empezar de nuevo",
    codesHeading: "Guarde sus códigos de recuperación",
    codesOn: "La autenticación en dos pasos está activada.",
    codesReplaced: "Estos reemplazan sus códigos anteriores. Los códigos antiguos ya no funcionan.",
    codesHint: "Use uno si no puede usar su aplicación de autenticación. Cada código funciona una vez. No podrá verlos de nuevo.",
    codesListLabel: "Códigos de recuperación",
    copyCodesButton: "Copiar todos los códigos",
    codesCopied: "Códigos copiados. Guárdelos en un lugar seguro.",
    copyFailed: "No se pudo copiar. Seleccione el texto y cópielo usted.",
    downloadButton: "Descargar códigos",
    codesDownloaded: "Descarga iniciada. Revise el archivo antes de salir.",
    codesFileTitle: "Códigos de recuperación de Cluckwork para {{email}}",
    codesLockedHint: "Guarde los códigos y luego marque la casilla para terminar.",
    savedCheckbox: "Guardé mis códigos de recuperación en un lugar seguro.",
    doneButton: "Listo",
    codesDroppedNotice: "Se quitaron sus códigos de recuperación porque la sesión cambió en otra pestaña. Use Regenerar en la pantalla Cuenta para obtener un juego nuevo.",
    replacedMessage: "Su nueva aplicación de autenticación está configurada. La anterior ya no funciona.",
    turnedOffMessage: "La autenticación en dos pasos está desactivada.",
    codesMissing: "Algo salió mal y no llegaron códigos de recuperación. Regenérelos para obtener un juego nuevo.",
    regenerateNotEnabled: "La autenticación en dos pasos no está activada en su cuenta, así que no tiene códigos de recuperación que reemplazar.",
    // #1284 — the Security section's passkeys (#1283 "Account / Security A" and "Registration A").
    passkeysHeading: "Llaves de acceso",
    passkeysHint: "Inicie sesión con su huella, su cara o el PIN del dispositivo.",
    passkeysOffHint: "Las llaves de acceso están desactivadas en esta dirección web. Puede quitar una llave de acceso, pero no añadir una.",
    passkeysCount: "{{count}} de {{max}} llaves de acceso",
    passkeysLimit: "Tiene {{max}} llaves de acceso. Quite una antes de añadir otra.",
    passkeysMultiAddress: "Una llave de acceso solo funciona en la dirección web donde se creó.",
    passkeysEmpty: "Todavía no tiene llaves de acceso.",
    passkeysLoadFailed: "No se pudieron cargar sus llaves de acceso.",
    passkeyDefaultName: "Llave de acceso",
    passkeyCreatedLabel: "Creada",
    passkeySynced: "Sincronizada con sus otros dispositivos",
    addPasskeyButton: "Añadir llave de acceso",
    renameButton: "Renombrar",
    removeButton: "Quitar",
    addPasskeyTitle: "Añadir llave de acceso",
    addPasskeyBody: "Primero, confirme que es usted.",
    renamePasskeyTitle: "Renombrar llave de acceso",
    renamePasskeyBody: "Elija un nombre que reconozca.",
    saveNameButton: "Guardar nombre",
    removePasskeyTitle: "¿Quitar la llave de acceso?",
    removePasskeyBody: "Ya no podrá usar esta llave de acceso para iniciar sesión.",
    removePasskeyButton: "Quitar llave de acceso",
    passkeySessionWarning: "Los otros dispositivos y aplicaciones conectadas tendrán que iniciar sesión de nuevo. Este dispositivo sigue con la sesión iniciada.",
    passkeyRemovedMessage: "Llave de acceso quitada. Los otros dispositivos y aplicaciones conectadas tendrán que iniciar sesión de nuevo.",
    createPasskeyHeading: "Crear llave de acceso",
    createPasskeyHint: "Su teléfono o computadora le pedirá que confirme con su huella, su cara o su PIN.",
    passkeyNameLabel: "Nombre de la llave de acceso",
    passkeyNameHint: "Elija un nombre que reconozca.",
    passkeyNameRequired: "Escriba un nombre.",
    passkeyDeviceName: "Se guarda en su dispositivo como {{email}} ({{farm}}).",
    createPasskeyButton: "Crear llave de acceso",
    tryAgainButton: "Intentar de nuevo",
    passkeyWaiting: "Termine de crear la llave de acceso en su navegador.",
    passkeyCancelled: "Se canceló la creación de la llave de acceso. No se añadió ninguna llave de acceso.",
    passkeyExists: "Este dispositivo ya tiene una llave de acceso para su cuenta.",
    passkeyFailed: "No se pudo crear la llave de acceso. Inténtelo de nuevo.",
    passkeyCreatedHeading: "Llave de acceso creada",
    passkeyReady: "{{name}} está lista para usarse.",
    passkeyReadyHint: "Su dispositivo comprueba su huella, su cara o su PIN cuando usa esta llave de acceso.",
    passkeyManageHint: "Puede renombrarla o quitarla en Cuenta / Seguridad.",
    passkeyUnsupportedHeading: "No se puede crear una llave de acceso aquí",
    passkeyUnsupported: "Este navegador o dispositivo no admite llaves de acceso.",
    passkeyUnsupportedHint: "Pruebe con un navegador compatible u otro dispositivo.",
    backToSecurityButton: "Volver a Seguridad",
    passkeyLastFactor: "No puede quitar su último factor. Configure primero otra llave de acceso o la aplicación de autenticación.",
    passkeyLastFactorOff:
      "No puede quitar su último factor aquí. Abra Cluckwork en una dirección web donde las llaves de acceso estén activadas, o pida a otro propietario que quite sus llaves de acceso.",
    passkeyBackupSuggestion: "Agregue una segunda llave de acceso o configure la aplicación de autenticación para tener otra forma de entrar.",
  },
  // #799 — Connected apps: the Account panel and the Owner's farm-wide page.
  connectedApps: {
    heading: "Aplicaciones conectadas",
    hint: "Aplicaciones que permitió actuar como usted. Cada una solo puede hacer lo que usted puede.",
    count: "{{count}} aplicaciones conectadas pueden actuar como usted.",
    count_one: "{{count}} aplicación conectada puede actuar como usted.",
    empty: "No hay aplicaciones conectadas. Una aplicación que permita actuar como usted aparece aquí.",
    nudge: "{{app}} no se ha usado en {{days}} días. Desconéctela si ya no la usa.",
    inUse: "En uso",
    notUsedYet: "Aún sin usar",
    idle: "Sin usar desde hace {{days}} días",
    can: "Puede",
    connected: "Conectada",
    lastUsed: "Último uso",
    disconnect: "Desconectar",
    disconnectApp: "Desconectar {{app}}",
    disconnectPersonApp: "Desconectar {{app}} de {{person}}",
    confirmTitle: "¿Desconectar {{app}}?",
    confirmBody: "{{app}} deja de funcionar en su próxima solicitud. Para volver a usarla, conéctela de nuevo con su contraseña.",
    confirmBodyOwner: "{{app}} deja de funcionar para {{person}} en su próxima solicitud. {{person}} conserva su acceso y puede volver a conectarla.",
    disconnected: "{{app}} está desconectada. Deja de funcionar en su próxima solicitud.",
    failed: "No se desconectó {{app}}. Vuelva a intentarlo.",
    loadFailed: "No se pudieron cargar las aplicaciones conectadas. Recargue la página para intentarlo de nuevo.",
    farmEyebrow: "Toda la granja",
    farmHint: "Todas las aplicaciones que alguien de esta granja ha conectado. Desconectar una hace menos que desactivar a la persona, que conserva su acceso y puede volver a conectarla.",
    person: "Persona",
    everyone: "Todos",
    app: "Aplicación",
    connections: "{{count}} conexiones",
    connections_one: "{{count}} conexión",
    people: "{{count}} personas",
    people_one: "{{count}} persona",
    farmCount: "{{connections}}, {{people}}",
    allowLabel: "Permitir aplicaciones conectadas",
    allowHint: "Desactivado: se rechazan las conexiones nuevas y las aplicaciones conectadas se detienen en su próxima solicitud.",
    allowOn: "Las aplicaciones conectadas están activadas.",
    allowOff: "Las aplicaciones conectadas están desactivadas.",
    allowFailed: "No se pudo cambiar. Inténtelo de nuevo.",
    farmEmpty: "Nadie de esta granja ha conectado una aplicación.",
  },
  errors: {
    "Auth.OwnerCannotTurnOffTwoFactor": "Todo propietario debe mantener un segundo factor activado, así que no puede desactivarlo.",
    "Auth.LastFactor": "Todo propietario debe mantener un segundo factor activado, así que no puede quitar su última llave de acceso.",
    "Identity.StepUpRequired": "Su confirmación ya no es válida. Confirme nuevamente que es usted.",
    "Auth.Forbidden": "No tiene permiso para hacer esto.",
    "Users.CannotResetOwnTwoFactor": "No puede restablecer su propia autenticación en dos pasos. Pida a otro propietario.",
    // #1284 — the passkey routes' refusals (record 1282 "What a caller sees").
    "Passkeys.Off": "Las llaves de acceso están desactivadas en esta dirección web.",
    "Passkeys.NotFound": "No se encontró esta llave de acceso. Recargue la página.",
    "Auth.PasskeyRefused": "No se aceptó la llave de acceso. Inténtelo de nuevo.",
    "Auth.PasskeyLimitReached": "Ya tiene el máximo de llaves de acceso permitido. Quite una antes de añadir otra.",
    "Users.CannotRemoveOwnPasskeys": "No puede quitar aquí sus propias llaves de acceso. Quítelas en Cuenta / Seguridad.",
    // #1284 — every 401 with this title reads it: a request with a step-up
    // grant, which the API layer never resends (refresh.ts isUnresendable),
    // and any request whose session really ended, before the sign-in screen.
    "Auth.CredentialsSuperseded": "Su inicio de sesión cambió, así que esto no se hizo. Inténtelo de nuevo, o vuelva a iniciar sesión si se lo piden.",
    "Me.Language.Format": "El idioma debe ser un código de 2 a 8 letras, por ejemplo 'en'.",
    "EggLot.AssignedFlocksInsufficientStock":
      "Sus parvadas asignadas no tienen suficiente stock para esta venta. Un "
      + "propietario puede habilitar la venta desde otras parvadas "
      + "en Configuración de la granja.",
    // #721
    "SalesOrder.DiscountReasonRequired":
      "Una línea de este pedido ahora tiene un precio por debajo del de lista. Vuelva a "
      + "cargar el pedido y confírmelo otra vez: necesita un motivo del descuento.",
    "SalesOrder.DiscountReasonNotApplicable":
      "Ninguna línea de este pedido está ya por debajo del precio de lista, así que no "
      + "admite motivo del descuento. Vuelva a cargar el pedido y confírmelo otra vez.",
    // #727
    "SalesOrder.DiscountCeilingExceeded":
      "Una línea de este pedido tiene más descuento del que permite esta granja. Un "
      + "propietario o gerente puede confirmarlo. Solo un propietario puede cambiar "
      + "Descuento máximo en Configuración de la granja.",
    "SalesOrder.DiscountNotMeasurable":
      "Una línea de este pedido tiene un descuento que no se puede comparar con el "
      + "máximo. Un propietario o gerente debe confirmarlo.",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for the shared nav chrome (previously English-only under
  // the now-dropped English-first policy). Keys mirror en.ts nav exactly.
  // "groupYou" ("You") translated literally as "Usted" (formal register,
  // matching account.* elsewhere) — flag for native review, an unusual
  // section-heading rendering worth a second look.
  nav: {
    // Section headings (NavGroup.labelKey).
    groupOverview: "Resumen",
    groupProduction: "Producción",
    groupSalesStock: "Ventas y existencias",
    groupInsights: "Estadísticas",
    groupSetup: "Configuración",
    groupYou: "Usted",
    groupHelp: "Ayuda",

    // Destination labels (NavEntry.labelKey).
    dashboard: "Panel",
    dailyEntry: "Registro diario",
    flocks: "Lotes",
    feed: "Alimento",
    water: "Agua",
    inventory: "Inventario",
    stock: "Existencias",
    customers: "Clientes",
    sales: "Ventas",
    history: "Historial",
    reports: "Informes",
    expenses: "Gastos",
    farmSettings: "Configuración de la granja",
    grades: "Grados",
    products: "Productos",
    users: "Usuarios",
    connectedApps: "Aplicaciones conectadas",
    audit: "Auditoría",
    export: "Exportación",
    account: "Cuenta",
    // Distinct key from groupHelp above, same coincidental-equal-text
    // treatment as en.ts's own comment describes.
    help: "Ayuda",

    // AppLayout chrome.
    skipToContent: "Saltar al contenido principal",
    primaryNavAriaLabel: "Principal",
    signOut: "Cerrar sesión",
    // machine-drafted (#182) — pending native review. #936: More-menu
    // recovery action for a deferred update prompt.
    updateAvailableAction: "Actualización disponible",
    versionLabel: "v{{version}}",
    farmLoadFailedNeverLoaded:
      "No se pudo cargar la configuración de esta granja, así que las "
      + "fechas siguen a este dispositivo en lugar de a la granja.",
    farmLoadFailedStale:
      "No se pudo volver a leer la configuración de esta granja, así que "
      + "lo que ve aquí podría estar desactualizado.",
    tryAgain: "Reintentar",
    titleSuffix: " — Cluckwork",

    // BottomNav chrome.
    tabBarAriaLabel: "Secciones",
    moreButton: "Más",
    menuTitle: "Menú",
    allSectionsAriaLabel: "Todas las secciones",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for NumberField's stepper buttons. {{label}} is the
  // caller-supplied field name, interpolated not translated.
  numberField: {
    increaseLabel: "Aumentar {{label}}",
    decreaseLabel: "Disminuir {{label}}",
    increaseByLabel: "Aumentar {{label}} en {{step}}",
    decreaseByLabel: "Disminuir {{label}} en {{step}}",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for the app/screen error-boundary fallback UI.
  errorBoundary: {
    title: "Algo salió mal",
    screenBody:
      "Esta pantalla tuvo un problema y no pudo terminar de cargar. Todo lo "
      + "que ya había guardado está a salvo, pero es posible que tenga que "
      + "volver a escribir lo que todavía estaba escribiendo aquí. El resto "
      + "de la aplicación sigue funcionando.",
    appBody:
      "La aplicación tuvo un problema y no pudo terminar de cargar. "
      + "Recargar suele solucionarlo.",
    reload: "Recargar",
    backToDashboard: "Volver al panel",
    detailsSummary: "Detalles del error",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for the light/night mode toggle.
  themeToggle: {
    switchToLightMode: "Cambiar al modo claro",
    switchToNightMode: "Cambiar al modo nocturno",
    light: "Claro",
    night: "Nocturno",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for the shared useConfirm dialog's reason field. "Motivo"
  // matches the existing sales.voidReasonLabel precedent.
  useConfirm: {
    reasonLabel: "Motivo *",
    reasonRequired: "Se requiere un motivo.",
  },

  // machine-drafted (#182) — pending native review. Task CT1 (B1 catch-up):
  // backfilling es for the service-worker "update ready" banner
  // (UpdatePrompt.tsx, src/pwa).
  pwa: {
    updateAvailable: "Hay una nueva versión de Cluckwork lista.",
    versionChange: "v{{current}} → v{{available}}",
    reload: "Recargar",
    reloading: "Recargando…",
    later: "Más tarde",
  },
  namedEntityPicker: {
    loadMore: "Cargar más",
    loading: "Cargando…",
    noResults: "No hay coincidencias",
    clear: "Borrar",
    // #512 US3 — recuperación y anuncios de estado (picker-ui.md).
    retry: "Reintentar",
    unavailable: "No disponible",
    unavailableExplanation: "Este registro ya no está disponible.",
    searchFailed: "La búsqueda falló",
    loadMoreFailed: "Falló la carga adicional",
    results: "{{count}} resultados",
    // #826 — etiquetas propias de MUI Autocomplete (ver en.ts).
    close: "Cerrar",
    open: "Abrir",
  },
  splash: {
    continue: "Continuar",
    bannerAlt: "Banner de {{farmName}}",
  },

  sales: {
    draftOrderHeading: "Pedido en borrador",
    orderHeading: "Pedido",
    intro: "Cree pedidos, asigne existencias, liquide saldos y conserve el registro comercial.",
    orderContext: "Contexto del pedido",
    listValue: "Valor de lista",
    listValueIncomplete: "Valor de lista completo no disponible: una o más líneas no tienen un precio de lista comparable.",
    draftActions: "Acciones del borrador",

    manifestHeading: "Detalle del pedido",
    settlementHeading: "Liquidación",
    stockCommitment: "Huevos comprometidos",

    // Headings
    title: "Ventas",
    loading: "Cargando…",
    payments: "Pagos",
    ordersHeading: "Pedidos",

    // Buttons
    newOrder: "Nuevo pedido",
    newDraftOrder: "Nuevo pedido borrador",
    save: "guardar",
    cancelEdit: "cancelar",
    reloadLine: "recargar línea",
    editConflict: "Esta línea cambió desde que comenzó a editar. Sus datos se conservan. Recargue la línea para usar los valores más recientes antes de guardar.",
    edit: "editar",
    remove: "eliminar",
    addLine: "Agregar línea",
    confirmOrderButton: "Confirmar pedido (asigna existencias)",
    cancelDraft: "Cancelar borrador",
    // Intentional screen-specific lowercase variant, distinct from
    // common.close ("Cerrar") — mirrors en.sales.close (#182).
    close: "cerrar",
    voidPaymentButton: "anular",
    recordPayment: "Registrar pago",
    voidOrderButton: "Anular pedido (devuelve existencias)",
    open: "abrir",
    loadMore: "cargar más",

    // Form labels
    customer: "Cliente",
    date: "Fecha",
    product: "Producto",
    perLabel: "Por",
    quantity: "Cantidad",
    // #445
    quantityWithUnit: "Cantidad ({{unit}})",
    equalsEggs: "= {{count}} huevos",
    equalsEggs_one: "= {{count}} huevo",
    productOptionWithUnit: "{{name}} ({{count}} huevos/{{unit}})",
    productOptionWithUnit_one: "{{name}} ({{count}} huevo/{{unit}})",
    unitPriceWithCurrency: "Precio unitario ({{code}})",
    method: "Método",
    referenceOptional: "Referencia (opcional)",
    noteOptional: "Nota (opcional)",
    amountWithCurrency: "Monto ({{code}})",
    status: "Estado",

    // Table headers (shared across the items / payments / orders tables)
    qty: "Cant.",
    eggs: "Huevos",
    listPrice: "Precio de lista",
    unitPrice: "Precio unitario",
    discount: "Descuento",
    aboveList: "Sobre el precio de lista",
    atListShort: "A precio de lista",
    belowListBadge: "Por debajo de lista",
    // #727
    overMaximumBadge: "Sobre el máximo",
    discountTotal: "Descuento: −{{amount}} · {{percent}}% del precio de lista",
    discountTotalNoPct: "Descuento: −{{amount}} respecto al precio de lista",
    discountPartialNote: "parte de este pedido no tiene precio de lista",
    discountPartialOnly: "Sin descuento en las líneas que se pueden medir — parte de este pedido no tiene precio de lista.",
    discountUnknownOrder: "Ninguna línea tiene precio de lista — no se puede calcular el descuento de este pedido.",
    // #773
    discountUnrecordedOrder: "Ninguna línea tiene un precio de lista registrado — este pedido es anterior al registro de precios de lista, por lo que no se puede calcular su descuento.",
    discountPartlyUnrecordedOrder: "Algunas líneas no tienen precio de lista registrado y el resto no tenía ninguno con que compararse — no se puede calcular el descuento de este pedido.",
    discountBadge: "{{percent}}% · {{amount}}",
    discountBadgeNoPct: "{{amount}} respecto al precio de lista",
    // #721
    discountReasonHeadline: "Este pedido está {{amount}} por debajo del precio de lista, {{percent}}% del pedido, en {{below}} de {{total}} líneas.",
    discountReasonHeadlineNoPct: "Este pedido está {{amount}} por debajo del precio de lista, en {{below}} de {{total}} líneas.",
    discountReasonLine: "{{percent}}% · {{amount}}",
    discountReasonLineNoPct: "{{amount}} respecto al precio de lista",
    discountReasonLabel: "Motivo del descuento *",
    discountReasonRequired: "Elija un motivo del descuento.",
    discountReasonNoteLabel: "Nota (obligatoria para Otro)",
    discountReasonNoteRequired: "Describa el motivo.",
    discountReasonSummary: "Motivo del descuento: {{reason}}",
    discountReasonSummaryWithNote: "Motivo del descuento: {{reason}} ({{note}})",
    listPriceHintBelow: "{{amount}} por debajo del precio de lista ({{percent}}%)",
    listPriceHintAbove: "{{amount}} sobre el precio de lista ({{percent}}%)",
    listPriceHintAboveNoPct: "{{amount}} sobre el precio de lista",
    listPriceHintBelowNoPct: "{{amount}} por debajo del precio de lista",
    lineTotal: "Total de línea",
    reference: "Referencia",
    amount: "Monto",
    total: "Total",
    // #769 — ver en.ts. "Pendiente" es la palabra que usa la ayuda y el
    // glosario para esta misma columna (#688).
    outstanding: "Pendiente",
    settledBadge: "Liquidado",
    partlyPaidNote: "parte de este pedido está pagada",

    // aria-labels
    editQuantityAriaLabel: "Editar cantidad",
    editUnitPriceAriaLabel: "Editar precio unitario",

    // Status-filter options — status labels now come from enums:status (#182).
    allOption: "Todos",
    // #769 — un control aparte, no un valor del menú de estado.
    unpaidOnlyFilter: "Solo pendientes",

    // Unit picker (the sale unit, e.g. "3 Dozen") — text equals the enum value.
    // NOTE (flag for native review): "Flat" (a 2.5/30-egg flat) has no single
    // standard Spanish term across regions (cubeta/maple/panel all in use);
    // "Cubeta" chosen as the common Mexican-Spanish term.
    unitEgg: "Huevo",
    unitDozen: "Docena",
    unitFlat: "Cubeta",
    unitTray: "Bandeja",
    unitCarton: "Cartón",
    unitCase: "Caja",

    // Payment-method picker — text equals the enum value.
    methodCash: "Efectivo",
    methodCheck: "Cheque",
    methodCard: "Tarjeta",
    methodBankTransfer: "Transferencia bancaria",
    methodMobilePayment: "Pago móvil",
    methodOther: "Otro",

    // Misc UI text
    addCustomerFirst: "Agregue un cliente primero (Customers page) y luego cree un pedido.",
    // #512 (T039)
    pickCustomerOption: "— elija un cliente —",
    rowCustomerUnavailable: "Este cliente ya no está disponible.",
    filterCustomerUnavailable: "Este cliente ya no está disponible.",
    // #612
    farmWideAllocationNotice:
      "Este ajuste de la granja permite que sus confirmaciones de venta tomen stock de fuera de sus "
      + "parvadas asignadas.",
    // #727
    discountCeilingNotice:
      "Esta granja limita su descuento a un {{percent}}% sobre el precio de lista en "
      + "una sola línea. Un propietario o gerente puede confirmar un pedido que lo supere.",
    discountCeilingWarning: "Una línea de este pedido parece tener más de un {{percent}}% de descuento. "
      + "Al confirmar se comprueba el límite actual: si lo supera, solo un propietario o gerente "
      + "puede confirmarlo.",
    noOrdersMatch: "Ningún pedido coincide.",
    noOrdersMessage: "Aún no hay pedidos.",
    voidingNeedsAdmin: "Anular requiere un administrador.",
    voidReasonLabel: "Motivo de anulación: {{reason}}",
    orderTotal: "Total: {{amount}}",
    perUnit: "por {{unit}}",
    eggsCount: "({{count}} huevos)",
    // Interleaves JSX (<strong> around "outstanding …") — rendered via <Trans>.
    paymentsSummary: "Pagado {{paid}} — <strong>pendiente {{outstanding}}</strong>",

    // Inline validation messages
    enterValidAmount: "Ingrese un monto válido.",
    noDecimalPlaces: "Esta moneda no tiene decimales.",
    atMostDecimals: "Como máximo {{count}} decimales para esta moneda.",
    enterAmountGreaterThanZero: "Ingrese un monto mayor que cero.",
    invalidUnitPrice: "Precio unitario inválido.",
    // machine-drafted (#182) — pending native review.
    quantityMustBeWholeNumber: "La cantidad debe ser un número entero.",
    loadSalesDataFailed: "No se pudieron cargar los datos de ventas. ¿Está la API activa?",
    loadOrdersFailed: "No se pudieron cargar los pedidos.",
    loadPaymentsFailed: "No se pudieron cargar los pagos de este pedido.",

    // Confirm / askReason dialogs (title / body / confirmLabel)
    confirmOrderTitle: "¿Confirmar este pedido?",
    confirmOrderBody:
      "Las existencias se asignan del inventario, primero los lotes más antiguos (FIFO). " +
      "Una confirmación por error se puede deshacer con Anular, que devuelve las existencias.",
    confirmOrderConfirmLabel: "Confirmar pedido",
    cancelDraftTitle: "¿Cancelar este borrador?",
    cancelDraftBody: "El pedido pasa a cancelado y ya no se puede editar ni confirmar.",
    voidPaymentTitle: "¿Anular este pago?",
    voidPaymentBody: "El monto pendiente del pedido aumenta de nuevo por el valor del pago.",
    voidPaymentConfirmLabel: "Anular pago",
    voidOrderTitle: "¿Anular este pedido confirmado?",
    voidOrderBody: "Las existencias asignadas vuelven exactamente a los lotes de huevos de donde provinieron.",
    voidOrderConfirmLabel: "Anular pedido",

    // Templated success messages
    orderConfirmed: "Pedido {{ref}} confirmado — existencias asignadas (FIFO).",
    draftOrderCancelled: "Pedido borrador cancelado.",
    paymentRecorded: "Pago registrado.",
    paymentVoided: "Pago anulado — el monto pendiente aumentó de nuevo.",
    orderVoided: "Pedido {{ref}} anulado — existencias devueltas al inventario.",
    // #987 — la lista en el teléfono.
    ordersCaption: "Más recientes primero",
    allStatusesChip: "Todos los estados",
    allCustomersChip: "Todos los clientes",
    filtersTitle: "Filtros",
    filtersDoneButton: "Listo",
    discountShort: "{{percent}}% menos",
    dueShort: "{{amount}} pendiente",
    linesHeader: "Líneas",
    noteHeader: "Nota",
    voidReasonHeader: "Motivo de anulación",
    orderDetailsDialogTitle: "{{reference}} · {{customer}}",
    paymentDetailsDialogTitle: "{{date}} · {{method}}",
    paymentRecordedStatus: "Registrado",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling es for the Daily entry capture screen (Task 11, en.ts, batch
  // B2). Keys mirror en.ts dailyEntry exactly, including the
  // {{status}}/{{n}}/{{count}}/{{grade}}/{{losses}}/{{total}}/{{cracked}}/
  // {{dirty}}/{{discarded}} placeholders (no <Trans> tags in this namespace).
  // The entry-locked banner's status word goes through the `enums`
  // statusLabel helper, not a key here.
  dailyEntry: {
    title: "Cuente y clasifique los huevos de hoy",

    // Imperative messages
    loadFlocksGradesFailed: "No se pudieron cargar los lotes/grados. ¿Está la API activa?",
    deepLinkUnavailable:
      "Este enlace de edición apunta a un lote o fecha que ya no está "
      + "disponible — se usan los valores predeterminados habituales en su lugar.",

    // "Editing draft" badge
    editingDraftBadge: "Editando borrador",

    // Flock + date context row
    flockLabel: "Lote",
    noFlocksYetOption: "— aún no hay lotes —",
    // #512 — trigger cerrado del FlockPicker antes del valor por defecto.
    selectFlockOption: "Seleccionar lote",
    depletedFlockSuffix: " — agotado, solo para registrar fechas pasadas",
    dateLabel: "Fecha",
    newFlockButton: "+ nuevo lote",

    // New-flock dialog
    newFlockDialogTitle: "Nuevo lote",
    nameLabel: "Nombre",
    breedLabel: "Raza",
    placedLabel: "Colocación",
    birdsLabel: "Aves",
    createFlockButton: "Crear lote",

    // Locked-day / prefill-failure banners
    entryLockedBanner:
      "Este día ya está {{status}} — sus lotes de huevos existen. "
      + "Las correcciones se hacen desde Historial (administradores: ajustar o anular).",
    prefillFailedBanner:
      "No se pudo comprobar si este día ya tiene un registro — el guardado "
      + "está bloqueado para no sobrescribir datos existentes.",

    // Step headings
    stepLabel: "Paso {{n}}",
    stepOfTotal: "de 2:",
    eggCountsHeading: "Conteo de huevos",
    gradingHeading: "Clasificación",
    gradedCountCaption: "Contados {{graded}}",
    collectionHeading: "1 · Cuente la recolección",
    collectionCaption: "Recolección y conteos apartados",
    gradingWorkbenchHeading: "2 · Clasifique los huevos vendibles",
    gradingTargetCaption: "Objetivo {{target}}",

    attentionHeading_one: "{{count}} cosa.",
    attentionHeading_other: "{{count}} cosas.",
    attentionDraftItem: "Borrador no enviado",
    attentionMortalityItem: "Mortalidad {{count}} registrada, el conteo de la parvada bajará a {{flockCountAfter}} al enviar",
    gradeRowLabel: "Fila de {{grade}}",

    // Count field labels
    totalEggsLabel: "Total de huevos",
    crackedLabel: "Rotos",
    dirtyLabel: "Sucios",
    discardedLabel: "Descartados",
    mortalityLabel: "Mortalidad",
    totalEggsCaption: "Todos los huevos recogidos hoy",
    mortalityEventCaption: "Evento del lote · aves",

    // Reconciliation readouts (counts pane)
    countsExceedTotalMessage:
      "Rotos + sucios + descartados ({{losses}}) superan el total de huevos ({{total}}).",
    sellableLabel: "Vendibles",
    sellableFormula: "{{total}} − {{cracked}} − {{dirty}} − {{discarded}}",
    collectionTotalsLabel: "Totales de recolección",
    gradingTotalsLabel: "Totales de clasificación",
    setAsideLabel: "Apartados",
    sellableTargetLabel: "Objetivo vendible",
    gradedLabel: "Clasificados",
    stillToGradeLabel: "Faltan por clasificar",
    gradingProgress: "{{graded}} de {{target}}",
    deactivatedGradeSuffix: " (desactivado)",

    // Remainder-assignment gesture (grading pane)
    takeRemainderAriaLabel: "Poner los {{count}} restantes en {{grade}}",
    takeRemainderButton: "+{{count}}",
    armAriaLabel: "Elegir un grado para los {{count}} restantes",
    disarmAriaLabel: "Cancelar la elección de grado",
    armButton: "poner todo en…",
    disarmButton: "elegir un grado…",

    // The `grading` derived object's copy (chip + pinned footer)
    fixCountsFirst: "Corrija los conteos primero",
    fixCountsShort: "corrija los conteos",
    overSellableCount: "por encima del conteo vendible",
    overShort: "de sobra",
    gradedDayAddsUp: "clasificados — el día cuadra",
    allGradedShort: "todo clasificado",
    leftToGrade: "por clasificar",
    leftShort: "restantes",

    // Pinned footer (phone-only summary + saves)
    countsExceedFooterMessage: "Las pérdidas superan el total — corrija los conteos",
    // #446
    daySupportFeed: "Alimento: {{count}} registros (est. {{cost}})",
    daySupportFeed_one: "Alimento: {{count}} registro (est. {{cost}})",
    // Cost dropped when the day's rows span currencies — never a blended sum.
    daySupportFeedNoCost: "Alimento: {{count}} registros",
    daySupportFeedNoCost_one: "Alimento: {{count}} registro",
    daySupportFeedNone: "Alimento: 0 registros",
    daySupportWater: "Agua: {{count}} registros",
    daySupportWater_one: "Agua: {{count}} registro",
    daySupportWaterNone: "Agua: 0 registros",
    stepperUnitCaption: "Contando por {{unit}} — cada toque de − / + mueve {{count}} huevos. Escribir sigue ingresando números exactos.",
    sellableWord: "vendible",
    saveDraftButton: "Guardar borrador",
    submitButton: "Enviar día",

    // Submit confirmation dialog (one-way action, #59)
    confirmSubmitTitle: "¿Enviar este día?",
    confirmSubmitBody:
      "Se crean los lotes de huevos y el registro ya no se puede editar. "
      + "Las correcciones después de esto necesitan un ajuste de un gerente.",
    confirmSubmitLabel: "Enviar día",

    // Save-result messages
    submittedMessage: "Enviado — se crearon {{count}} lote(s) de huevos.",
    draftSavedMessage: "Borrador guardado.",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling es for the Dashboard landing screen (Task 12, en.ts, batch
  // B2). Keys mirror en.ts dashboard exactly, including the {{count}}
  // placeholder (no <Trans> tags in this namespace). The two status pills on
  // this screen go through the `enums` statusLabel helper, not a key here.
  dashboard: {
    morningHeading: "Buenos días. Así está la granja.",
    morningBrief: "Resumen de la mañana",
    farmTime: "{{time}} hora de la granja",
    allHousesRecorded: "Todas las naves tienen un registro hoy.",
    collectionTitle: "Recolección de la mañana",
    collectedToday: "Recolectados hoy",
    availableStockTitle: "Existencias disponibles",
    recentOrdersTitle: "Pedidos recientes",
    layRateTitle: "Tasa de postura",
    flockScopeLabel: "Lote",
    allFlocksOption: "Todos los lotes",
    chooseFlockTitle: "Elegir lote",
    searchAccessibleFlocksLabel: "Buscar lotes accesibles",
    flockListUnavailableMessage: "No se pudo cargar la lista de lotes.",
    accessibleFlocksCount_one: "{{count}} lote accesible",
    accessibleFlocksCount_other: "{{count}} lotes accesibles",
    accessibleFlocksCountAtLeast: "{{count}}+ lotes accesibles",
    layRateContext: "{{scope}} · {{from}}–{{to}}",
    legendComplete: "Completo",
    legendPartial: "Parcial",
    legendNoEntry: "Sin registro",
    gradeColumn: "Grado",
    countColumn: "Cantidad",
    shareColumn: "Proporción",

    title: "Panel",

    // Imperative messages
    loadFailed: "No se pudo cargar el panel. ¿Está la API activa?",
    panelLoadError: "No se pudo cargar.",

    // Estado de captura (#654)
    todayPanelTitle: "Hoy",
    todayInCount_one: "{{in}} de {{count}} caseta registrada",
    todayInCount_other: "{{in}} de {{count}} casetas registradas",
    todayInCountAtLeast: "{{in}} de al menos {{count}} casetas registradas",
    noFlocksMessage: "Aún no hay lotes — cree uno en la página de Registro diario.",
    noEntryBadge: "Sin registro",
    todaySoFarLabel: "Hoy hasta ahora",
    yesterdayByClose: "Ayer al cierre: {{total}}",
    recordAction: "Registrar",
    recordHouseAction: "Registrar {{flock}}",
    continueHouseAction: "Continuar {{flock}}",
    entryStateRecordedTime: "Registrado {{time}}",
    entryStateDraftTime: "Borrador, guardado {{time}}",
    attentionHouseNotRecorded: "{{flock}} sin registrar",
    attentionGradeBelowFloor: "Las existencias de {{grade}} están {{short}} por debajo del mínimo",
    attentionGradesBelowFloor: "{{grades}} grados por debajo del mínimo",
    attentionMore_one: "+{{count}} más",
    attentionMore_other: "+{{count}} más",
    tileLinkLabel: "{{flock}}: abrir el registro de hoy",
    tileLinkLabelMissing: "{{flock}}: sin registro todavía, abrir el registro de hoy",
    recordTodayHint: "Registrar hoy",
    pagerHouses: "Naves {{first}} a {{last}} de {{total}}",
    pagerHousesAtLeast: "Naves {{first}} a {{last}} de al menos {{total}}",
    housesIncompleteNotice: "Se muestran las primeras {{total}} naves. Puede haber más.",
    entriesIncompleteNotice: "No se pudieron leer todos los registros, así que el estado y el total de hoy cubren parte de la granja.",
    entriesIncompleteBrief: "Todas las naves leídas hasta ahora tienen registro de hoy, pero no se pudieron leer todos los registros.",
    pagerOrders: "Pedidos {{first}} a {{last}} de {{total}}",
    pagerOrdersOpen: "Pedidos {{first}} a {{last}}",
    pagerPrevious: "Página anterior de {{panel}}",
    pagerNext: "Página siguiente de {{panel}}",
    pagerNextFailed: "No se pudo cargar la página siguiente.",
    pagerRetryNext: "Reintentar la página siguiente de {{panel}}",

    // Últimos 14 días (#654)
    trendPanelTitle: "Tendencia de la tasa de postura",
    trendStripLabel: "Huevos por día, {{range}}. Máximo {{max}}, promedio {{avg}}. Todos los lotes registraron todos los días.",
    trendStripLabelBlanks_one: "Huevos por día, {{range}}. Máximo {{max}}, promedio {{avg}} entre los períodos que registraron todos los lotes. {{blank}} período no está completo.",
    trendStripLabelBlanks_other: "Huevos por día, {{range}}. Máximo {{max}}, promedio {{avg}} entre los períodos que registraron todos los lotes. {{blank}} períodos no están completos.",
    trendStripLabelNone: "Huevos por día, {{range}}. Ningún día de este período tiene registro.",
    trendStripLabelPartialScale: "Huevos por día, {{range}}. Máximo {{max}}, solo períodos incompletos. Ningún período fue registrado por todos los lotes, así que no hay promedio.",
    trendStripLabelNoFlocks: "Huevos por día, {{range}}. No hubo ningún lote en la granja en este período.",
    trendScaleTitle: "Huevos por día · escala de días completos",
    // #916 — sin día completo en el período: la escala usa el máximo PARCIAL,
    // con una etiqueta distinta para que nadie lo lea como producción total.
    trendScaleTitlePartial: "Huevos por día · solo días incompletos",
    trendScaleTitleNone: "Huevos por día · sin cifras registradas",
    trendPeak: "Máximo {{total}}",
    trendCompleteAvg: "Prom. de días completos {{total}}",
    trendNoCompleteAvg: "Sin promedio de días completos",
    trendDayTip_one: "{{date}} – {{total}} huevo",
    trendDayTip_other: "{{date}} – {{total}} huevos",
    trendDayTipPartial_one: "{{date}} – {{total}} huevo, {{recorded}} de {{expected}} lotes",
    trendDayTipPartial_other: "{{date}} – {{total}} huevos, {{recorded}} de {{expected}} lotes",
    trendDayTipNone: "{{date}} – sin registro",
    trendDayTipNoFlocks: "{{date}} – sin lotes",
    henDaySubLabel_one: "Postura, {{range}} frente al {{days}} día anterior",
    henDaySubLabel_other: "Postura, {{range}} frente a los {{days}} días anteriores",
    rangeSpan: "{{from}} – {{to}}",
    rangeLabel: "Período",
    rangePresetOption_one: "Último {{total}} día",
    rangePresetOption_other: "Últimos {{total}} días",
    rangeCustomOption: "Período personalizado…",
    rangeFromLabel: "Desde",
    rangeToLabel: "Hasta",
    rangeApply: "Aplicar",
    rangeErrorIncomplete: "Indique ambas fechas.",
    rangeErrorBeforeCalendar: "El período debe dejar espacio para un período igual antes de él.",
    rangeErrorOrder: "La fecha inicial no debe ser posterior a la final.",
    rangeErrorFuture: "El período debe terminar el {{date}} o antes.",
    rangeErrorTooLong_one: "Elija un período de {{days}} día como máximo.",
    rangeErrorTooLong_other: "Elija un período de {{days}} días como máximo.",
    // #941 — la vista ampliada: todo el período como mapa, con una ventana
    // diaria que se desplaza debajo.
    expandLabel: "Ampliar",
    expandAriaLabel: "Ampliar el gráfico de tasa de postura",
    expandClose: "Volver al panel",
    expandEscapeHint: "Escape cierra",
    expandPrev: "Días anteriores",
    expandNext: "Días posteriores",
    expandMapLabel_one: "Período completo · {{days}} día",
    expandMapLabel_other: "Período completo · {{days}} días",
    expandShown_one: "{{from}} – {{to}} de {{days}} día",
    expandShown_other: "{{from}} – {{to}} de {{days}} días",
    expandAllShown_one: "Se muestra {{days}} día completo",
    expandAllShown_other: "Se muestran los {{days}} días",
    henDayDeltaUp: "+{{delta}} pts",
    henDayDeltaDown: "−{{delta}} pts",

    // Existencias (#654)
    stockPanelTitle: "Existencias",
    noStockMessage: "Aún no hay existencias — registre y envíe un registro diario.",
    eggsAvailableLabel_one: "huevo disponible",
    eggsAvailableLabel_other: "huevos disponibles",
    stockLedgerLabel: "Existencias por grado",
    stockCaptionRestricted: "{{restricted}} restringidos",
    stockBelowFloorRowLabel: "{{grade}} está por debajo de su mínimo de existencias",
    stockCaptionBelowFloor:
      "Las existencias de {{grade}} están {{short}} por debajo de su mínimo de {{floor}}",
    stockCaptionBelowFloorMany: "{{grades}} grados están por debajo de su mínimo de existencias",

    // Ventas recientes (oculto para Solo lectura/Denegado, #127)
    salesPanelTitle: "Ventas recientes",
    noOrdersMessage: "Aún no hay pedidos.",
    rowCustomerUnavailable: "Este cliente ya no está disponible.",
    salesRowConfirmAction: "Revisar para confirmar",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling es for the Water capture + correction screen (Task 13, en.ts,
  // batch B2). Keys mirror en.ts water exactly, including the {{unit}}
  // placeholder (no <Trans> tags in this namespace). Source/Unit picker
  // values go through the `enums` waterSourceLabel/waterUnitLabel helpers,
  // not a key here.
  // #446 — machine-drafted, pending native review (translate-now policy).
  feed: {
    contextLabel: "Contexto de alimentación",
    rationCheck: "Comprobación de la ración",
    onHand: "Disponible",
    issue: "Consumo",
    afterIssue: "Después del consumo",

    title: "Alimento",
    logButton: "Registrar alimento",
    logFormTitle: "Registrar alimento",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Filtros",
    allFlocksChip: "Todas las parvadas",
    allDatesChip: "Todas las fechas",
    rangeChip: "{{from}} – {{to}}",
    loadFailed: "No se pudieron cargar las parvadas y los artículos de alimento. ¿Está activa la API?",
    loadRecordsFailed: "No se pudieron cargar los registros de alimento.",
    intro:
      "Registre lo que se alimentó a cada parvada. El inventario se descuenta "
      + "de las compras más antiguas primero y el costo estimado proviene de esos lotes.",
    flockLabel: "Parvada",
    // #512 — trigger cerrado del FlockPicker antes del valor por defecto.
    selectFlockOption: "Seleccionar parvada",
    depletedFlockSuffix: " — agotada, solo registro retroactivo",
    itemLabel: "Artículo",
    itemOption: "{{name}} ({{onHand}} {{unit}} disponibles)",
    dateLabel: "Fecha",
    quantityLabel: "Cantidad",
    quantityLabelWithUnit: "Cantidad ({{unit}})",
    noteLabel: "Nota",
    recordFeedButton: "Registrar alimento",
    quantityMustBePositive: "La cantidad debe ser un número positivo.",
    recordedMessage: "Alimento registrado.",
    correctionsHint:
      "Una alimentación mal ingresada se corrige con un ajuste de Inventario en el "
      + "lote afectado — los registros de alimento nunca se editan.",
    filterFlockLabel: "Filtrar por parvada",
    // #512 T038 — la identidad de la fila no se pudo resolver; el filtro se
    // mantiene EXACTO (nunca se sustituye) y el reintento reemite solo el GET.
    filterFlockUnavailable:
      "La parvada registrada en estos registros ya no está disponible.",
    rowFlockUnavailable: "Esta parvada ya no está disponible.",
    inactiveItemSuffix: " — inactivo, consumiendo existencias restantes",
    inactiveEmptyItemSuffix: " — inactivo, sin existencias",
    recordsHeading: "Uso de alimento",
    recordsCaption: "Registro cronológico",
    fromLabel: "Desde",
    toLabel: "Hasta",
    noRecordsMatch: "Ningún registro de alimento coincide.",
    noRecordsMessage: "Aún no hay registros de alimento.",
    dateHeader: "Fecha",
    flockHeader: "Parvada",
    itemHeader: "Artículo",
    amountHeader: "Cantidad",
    estimatedCostHeader: "Costo est.",
    noteHeader: "Nota",
    loadMoreButton: "cargar más",
  },
  water: {
    contextLabel: "Contexto del agua",
    directMode: "Cantidad directa",
    meterMode: "Lecturas del medidor",
    entryMode: "Modo de registro",
    readingCheck: "Comprobación de la lectura",
    result: "Resultado",

    title: "Agua",
    logButton: "Registrar agua",
    logFormTitle: "Registrar agua",
    correctFormTitle: "Corregir agua",
    detailsDialogTitle: "{{date}} · {{flock}}",
    filtersTitle: "Filtros",
    allFlocksChip: "Todas las parvadas",
    allDatesChip: "Todas las fechas",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages
    loadFlocksFailed: "No se pudieron cargar los lotes. ¿Está la API activa?",
    loadRecordsFailed: "No se pudieron cargar los registros de agua.",
    concurrentEditError:
      "Este registro se acaba de cambiar en otro lugar — recargue la lista "
      + "e inténtelo de nuevo.",

    intro:
      "Registre lo que bebió cada lote — una cantidad directa, o lecturas de "
      + "medidor (la cantidad es la diferencia del medidor). Los registros se "
      + "pueden corregir después; el lote y la fecha son fijos.",

    // Capture form labels
    flockLabel: "Lote",
    selectFlockOption: "Seleccionar lote",
    depletedFlockSuffix: " — agotado, solo para registrar fechas pasadas",
    dateLabel: "Fecha",
    sourceLabel: "Fuente",
    unitLabel: "Unidad",
    meterStartLabel: "Medidor inicial",
    meterEndLabel: "Medidor final",
    quantityLabelWithUnit: "Cantidad ({{unit}})",
    noteLabel: "Nota",

    // Capture form buttons
    recordWaterButton: "Registrar agua",
    saveCorrectionButton: "Guardar corrección",
    cancelEditButton: "cancelar edición",

    // Inline validation messages
    quantityMustBePositive: "La cantidad debe ser un número positivo.",
    bothMeterReadingsRequired: "Se requieren ambas lecturas del medidor.",

    // Save-result messages
    recordedMessage: "Agua registrada.",
    recordCorrectedMessage: "Registro de agua corregido.",

    // Records list — filters
    filterFlockLabel: "Filtrar por lote",
    filterFlockUnavailable:
      "El lote registrado en estos registros ya no está disponible.",
    rowFlockUnavailable: "Este lote ya no está disponible.",
    recordsHeading: "Registro de agua",
    recordsCaption: "Registro cronológico",
    fromLabel: "Desde",
    toLabel: "Hasta",
    noRecordsMatch: "Ningún registro de agua coincide.",
    noRecordsMessage: "Aún no hay registros de agua.",

    // Records table
    dateHeader: "Fecha",
    flockHeader: "Lote",
    amountHeader: "Cantidad",
    sourceHeader: "Fuente",
    metersHeader: "Medidores",
    noteHeader: "Nota",
    correctButton: "corregir",
    loadMoreButton: "cargar más",
  },

  // machine-drafted (#182) — pending native review. Task CT2 (B2 catch-up):
  // backfilling es for the Egg grade catalog admin screen (Task 14, en.ts,
  // batch B2 — the last B2 screen). Keys mirror en.ts grades exactly (no
  // placeholders in this namespace). The Type picker/cell goes through the
  // `enums` gradeTypeLabel helper, and the Active/Inactive status pill
  // through `enums` statusLabel — neither is a key here. Grade NAMES (g.name)
  // are free-form farm data and stay raw, never routed through the catalog.
  grades: {
    title: "Grados de huevo",
    loadingTitle: "Grados",
    entitySingular: "Grado",

    // Imperative message
    loadGradesFailed: "No se pudieron cargar los grados. ¿Está la API activa?",

    intro:
      "Los grados vendibles aparecen en los selectores de registro diario y "
      + "de pedidos. Desactivar un grado lo elimina de los selectores; las "
      + "existencias y el historial existentes no se ven afectados. Cada "
      + "grado puede llevar un mínimo de existencias: el punto en el que "
      + "Existencias y el Panel empiezan a avisar.",

    // Buttons
    newGradeButton: "Nuevo grado",
    newGradeDialogTitle: "Nuevo grado",
    editGradeDialogTitle: "Editar grado",
    addGradeButton: "Agregar grado",
    editButton: "editar",
    deactivateButton: "desactivar",
    activateButton: "activar",

    // Create-dialog form labels
    nameLabel: "Nombre *",
    typeLabel: "Tipo",
    sortLabel: "Orden",
    saleableLabel: "vendible",
    editNameLabel: "Nombre",

    // Table headers
    nameHeader: "Nombre",
    typeHeader: "Tipo",
    sortHeader: "Orden",
    saleableHeader: "Vendible",
    statusHeader: "Estado",

    // Saleable column's "yes" badge
    saleableYesBadge: "Sí",

    floorHeader: "Mínimo de existencias",
    floorLabel: "Mínimo de existencias (huevos)",
    floorNotSet: "Sin definir",
    floorHelp:
      "Avisa en Existencias y en el Panel cuando los huevos disponibles bajen "
      + "de esta cifra. Déjelo en blanco para no avisar.",
    floorOwnerOnlyMessage:
      "Solo un propietario puede cambiar el mínimo de existencias de un grado.",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling es for the Feed & inventory screen (Task 16, en.ts, batch
  // B3 — first of four B3 screens). Keys mirror en.ts inventory exactly,
  // including the {{name}}/{{quantity}}/{{unit}}/{{category}}/{{code}}
  // placeholders (no <Trans> tags in this namespace). Category and
  // movement-type displays go through the `enums`
  // inventoryCategoryLabel/inventoryMovementLabel helpers, not a key here —
  // the {{category}} placeholder in notFeedableMessage IS that
  // already-labelled value, per en.ts's own comment. "Lote" used throughout
  // for "lot" (a received inventory batch), matching the poultry-farm sense
  // of "lote" already established for nav.flocks/dailyEntry's "lote(s) de
  // huevos".
  inventory: {
    movementPolicy: "El uso se registra en Alimento. Las correcciones de existencias siguen siendo auditables.",
    movementHeading: "Registro de movimientos",
    chooseAnotherItem: "Elegir otro artículo",
    title: "Alimento e inventario",
    intro:
      "Reciba existencias como compras; cada cambio queda en el registro de "
      + "movimientos del artículo. Registre el uso de alimento por lote en la página de Alimento.",

    // Imperative messages
    loadInventoryFailed: "No se pudo cargar el inventario. ¿Está la API activa?",
    invalidCostError: "Costo inválido.",
    itemCreatedMessage: "Artículo creado.",
    loadLedgerFailed: "No se pudo cargar el registro de movimientos.",
    loadLotsFailed: "No se pudieron cargar los lotes del artículo.",
    quantityMustBePositive: "La cantidad debe ser un número positivo.",
    purchaseRecordedMessage: "Compra registrada — existencias recibidas.",
    adjustQuantityRequired:
      "La cantidad de ajuste debe ser un número distinto de cero (negativo "
      + "quita existencias).",
    adjustReasonRequired: "Se requiere un motivo para las correcciones.",
    correctionRecordedMessage: "Corrección registrada en el registro de movimientos.",

    // Page-head button + New/edit item dialogs
    newItemButton: "Nuevo artículo",
    newItemDialogTitle: "Nuevo artículo de inventario",
    editItemDialogTitle: "Editar artículo",
    itemNameLabel: "Nombre del artículo *",
    editItemNameLabel: "Nombre del artículo",
    categoryLabel: "Categoría",
    unitLabel: "Unidad *",
    editUnitLabel: "Unidad",
    defaultCostLabel: "Costo predeterminado/unidad",
    addItemButton: "Agregar artículo",

    // Item panel (opened item)
    itemPanelHeading: "{{name}} — {{quantity}} {{unit}} disponible(s)",
    recordPurchaseButton: "Registrar compra",
    recordUsageLink: "Registrar uso en la página de Alimento",
    correctStockButton: "Corregir existencias",
    notFeedableMessage:
      "Los artículos de {{category}} no se dan de comer a los lotes — el "
      + "uso solo aplica a artículos de Alimento, Suplemento y Aditivo.",
    correctionsNeedAdminMessage: "Las correcciones de existencias requieren un administrador.",
    noLotsMessage: "Aún no hay lotes — las correcciones se aplican a un lote recibido.",

    // Record-purchase dialog
    recordPurchaseDialogTitle: "Registrar compra — {{name}}",
    receivedLabel: "Recibido",
    quantityLabelWithUnit: "Cantidad ({{unit}})",
    unitCostLabel: "Costo unitario",
    unitCostWithCurrencyLabel: "Costo unitario ({{code}})",
    costPlaceholderItemDefault: "predeterminado del artículo",
    costPlaceholderRequired: "requerido",
    lotNumberLabel: "N.º de lote",
    expiryLabel: "Vencimiento",
    noteLabel: "Nota",
    recordPurchaseSubmitButton: "Registrar compra",

    // Record-usage dialog
    flockLabel: "Lote",
    depletedFlockSuffix: " (agotado — solo para registrar fechas pasadas)",
    dateLabel: "Fecha",

    // Correct-stock dialog
    correctStockDialogTitle: "Corregir existencias — {{name}}",
    lotFieldLabel: "Lote",
    typeLabel: "Tipo",
    adjustTypeAdjustmentOption: "Ajuste (±)",
    adjustTypeDiscardOption: "Desecho (baja)",
    adjustQuantityPlaceholderDiscard: "cantidad desechada",
    adjustQuantityPlaceholderCorrection: "± corrección",
    reasonLabel: "Motivo *",
    recordCorrectionButton: "Registrar corrección",

    // Movement ledger table
    noMovementsMessage: "Aún no hay movimientos — registre una compra arriba.",
    loadMoreButton: "cargar más",

    // Items table
    nameHeader: "Nombre",
    categoryHeader: "Categoría",
    onHandHeader: "Disponible",
    defaultCostHeader: "Costo predeterminado",
    statusHeader: "Estado",
    openButton: "abrir",
    editButton: "editar",
    deactivateButton: "desactivar",
    activateButton: "activar",
    // #987 — la lista en el teléfono.
    itemsHeading: "Artículos",
    itemsCaption: "Orden por nombre",
    unitHeader: "Unidad",
    lotsHeader: "Lotes",
    lotsOpenValue: "{{lots}} abiertos",
    costPerUnitShort: "{{cost}} / {{unit}}",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling es for the Product catalog + packed-unit conversions screen
  // (Task 17, en.ts, batch B3 — second B3 screen). Keys mirror en.ts
  // products exactly, including the {{count}}/{{code}}/{{unitCode}}
  // placeholders (no <Trans> tags in this namespace). Active/Inactive status
  // on both tables goes through the `enums` statusLabel helper, not a key
  // here. Product/grade names and unitCode are free-form farm data and stay
  // raw — never routed through the catalog.
  products: {
    title: "Productos",
    entitySingular: "Producto",
    packedUnitEntitySingular: "Unidad empacada",

    // Imperative messages
    loadCatalogFailed: "No se pudo cargar el catálogo. ¿Está la API activa?",
    enterPriceAsNumber: "Ingrese el precio como un número simple.",
    noDecimalPlaces: "Esta moneda no tiene decimales.",
    atMostDecimals: "Como máximo {{count}} decimales para esta moneda.",
    conflictRebindMessage:
      "Este producto fue cambiado por otra persona — el formulario ahora "
      + "muestra los valores más recientes; vuelva a aplicar sus cambios.",
    packedUnitConflictRebindMessage:
      "Esta unidad empacada fue cambiada por otra persona — el formulario ahora "
      + "muestra los valores más recientes; vuelva a aplicar sus cambios.",

    intro:
      "Lo que vende la granja. Cada producto de huevo se asocia a un grado "
      + "de huevo — las ventas toman existencias de los lotes de ese grado. "
      + "Desactivar quita un producto de los selectores; el historial "
      + "conserva su nombre.",

    // Page-head button + New/edit product dialogs
    newProductButton: "Nuevo producto",
    newProductDialogTitle: "Nuevo producto",
    editProductDialogTitle: "Editar producto",

    // Product form labels
    nameLabel: "Nombre",
    gradeLabel: "Grado",
    pickGradeOption: "Elegir un grado…",
    soldPerLabel: "Se vende por",
    defaultPriceLabel: "Precio predeterminado",
    defaultPriceWithCurrencyLabel: "Precio predeterminado ({{code}})",
    priceOptionalPlaceholder: "opcional",
    notesLabel: "Notas",
    addProductButton: "Agregar producto",

    // Packed-unit (egg-unit-conversion) dialog
    eggsPerUnit: "Huevos por {{unitCode}}",
    packedUnitDialogTitle: "Unidad de empaque",
    eggsPerUnitFieldLabel: "Huevos por unidad",
    activeCheckboxLabel: "activo",

    // Products table
    noProductsMessage: "Aún no hay productos.",
    nameHeader: "Nombre",
    gradeHeader: "Grado",
    soldPerHeader: "Se vende por",
    defaultPriceHeader: "Precio predeterminado",
    statusHeader: "Estado",
    editButton: "editar",
    deactivateButton: "desactivar",
    activateButton: "activar",

    // Packed units table
    packedUnitsHeading: "Unidades de empaque",
    packedUnitsIntro:
      "Cuántos huevos contiene cada unidad al vender (un cartón es de 12, "
      + "18 o 30 según su mercado — configure el suyo). Cambiar una unidad "
      + "solo afecta las ventas futuras; los pedidos ya registrados "
      + "conservan la cantidad con la que se vendieron.",
    unitHeader: "Unidad",
    eggsPerUnitHeader: "Huevos por unidad",
    alwaysOneMessage: "siempre 1",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling es for the Egg stock summary + drill-down screen (Task 18,
  // en.ts, batch B3 — third B3 screen). Keys mirror en.ts stock exactly,
  // including the {{available}}/{{grades}} placeholders (no <Trans> tags in
  // this namespace). The movement ledger's Type cell goes through the
  // `enums` stockMovementLabel helper, not a key here. Grade/lot names and
  // quantity values are free-form farm data and stay raw.
  stock: {
    restrictionPolicy: "Las existencias restringidas están presentes, pero no se pueden asignar a ventas.",
    gradesLabel: "Clasificaciones",
    noRestrictions: "Sin restricciones",

    floorBandTitle_one: "{{count}} grado está por debajo de su mínimo de existencias",
    floorBandTitle_other: "{{count}} grados están por debajo de su mínimo de existencias",
    floorBandItem: "{{grade}} está {{short}} por debajo de su mínimo de {{floor}}",
    belowFloorTag: "Bajo el mínimo",
    belowFloorTagLabel:
      "Por debajo del mínimo de existencias: {{available}} disponibles, "
      + "{{short}} por debajo del mínimo de {{floor}} huevos",
    shortfallLine: "{{short}} por debajo del mínimo de {{floor}}",
    floorAbove: "Mínimo {{floor}} · {{over}} por encima",
    floorNotSet: "Sin mínimo definido",
    floorPolicy: "El mínimo de existencias se define por grado en Grados.",
    title: "Existencias",

    // Imperative messages
    loadStockFailed: "No se pudieron cargar las existencias. ¿Está la API activa?",
    loadLotsFailed: "No se pudieron cargar los lotes del grado.",
    loadMovementsFailed: "No se pudieron cargar los movimientos del lote.",

    noStockMessage: "Aún no hay existencias — registre y envíe un registro diario.",

    // By-grade stock table
    availableHeader: "Disponible",
    restrictedHeader: "Restringido",
    lotsButton: "lotes",
    hideLotsButton: "ocultar lotes",
    totalAvailableMessage:
      "{{available}} huevos disponibles en {{grades}} grado(s). Restringido "
      + "= en retiro de medicamentos, bloqueado para la venta.",

    // Lots drill-down (per grade)
    lotsHeading: "Lotes",
    noLotsMessage: "Aún no hay lotes para este grado.",
    noLotsMatch: "Ningún lote coincide — pruebe un rango de fechas diferente.",
    producedOnHeader: "Fecha de producción",
    producedHeader: "Producido",
    historyButton: "historial",
    hideHistoryButton: "ocultar historial",
    // #465 — paginación + ventana de fechas sobre la tabla de lotes.
    fromLabel: "Desde",
    toLabel: "Hasta",
    loadMoreButton: "cargar más",

    // Movement ledger drill-down (per lot)
    movementLedgerHeading: "Registro de movimientos",
    movementLedgerIntro:
      "Cada cambio en los huevos disponibles de este lote — la suma "
      + "acumulada siempre es igual al saldo de arriba.",
    ledgerWhenHeader: "Cuándo (UTC)",
    ledgerTypeHeader: "Tipo",
    ledgerChangeHeader: "Cambio",
    ledgerReasonHeader: "Motivo",

    // #406 — baja / reconciliación por lote (solo Propietario/Gerente).
    writeOffButton: "dar de baja",
    writeOffNeedsAdminMessage: "Las correcciones de existencias requieren un Propietario o Gerente.",
    writeOffDialogTitle: "Corregir existencias — lote del {{date}}",
    writeOffTypeLabel: "Tipo",
    writeOffDirectionLabel: "Dirección",
    writeOffDirectionRemoveOption: "Quitar huevos (perdidos o menos de lo registrado)",
    writeOffDirectionAddOption: "Devolver huevos (el recuento encontró más)",
    writeOffQuantityLabel: "Huevos",
    writeOffReasonLabel: "Motivo",
    writeOffPreviewMessage: "{{current}} → {{result}} disponibles",
    writeOffSubmitButton: "Registrar corrección",
    writeOffRecordedMessage: "Corrección registrada — {{available}} disponibles ahora.",
    writeOffQuantityRequired: "Indique cuántos huevos.",
    writeOffReasonRequired: "Las correcciones requieren un motivo.",
    writeOffOutOfRangeMessage:
      "El resultado debe quedar entre 0 y los {{produced}} que produjo este lote. "
      + "Un recuento por encima de la producción es un ajuste de la entrada diaria.",
  },

  // machine-drafted (#182) — pending native review. Task CT3 (B3 catch-up):
  // backfilling es for the Flock roster + bird ledger screen (Task 19,
  // en.ts, batch B3 — last B3 screen). Keys mirror en.ts flocks exactly,
  // including the {{name}}/{{count}}/{{weeks}} placeholders (no <Trans>
  // tags in this namespace). The bird-ledger Type picker/cell and the
  // flocks table's Status badge go through the `enums`
  // flockMovementLabel/statusLabel helpers, not a key here. Flock
  // name/breed are free-form farm data and stay raw.
  flocks: {
    title: "Lotes",
    entitySingular: "Lote",

    // Imperative messages
    loadFlocksFailed: "No se pudieron cargar los lotes. ¿Está la API activa?",
    loadMovementsFailed: "No se pudieron cargar los movimientos.",
    conflictRebindMessage:
      "Este lote fue cambiado por otra persona — el formulario ahora "
      + "muestra los valores más recientes; vuelva a aplicar sus cambios.",
    conflictRebindFailedMessage:
      "Este lote fue cambiado por otra persona y no se pudieron cargar "
      + "sus valores más recientes — cierre el formulario y vuelva a intentarlo.",

    newFlockButton: "Nuevo lote",
    intro:
      "Agote cuando ya no queden aves; archive para ocultar un lote de los "
      + "selectores y del panel. El historial sigue resolviendo los nombres "
      + "de los lotes archivados.",

    // New-flock dialog
    newFlockDialogTitle: "Nuevo lote",
    nameLabel: "Nombre *",
    breedLabel: "Raza *",
    placedLabel: "Colocación",
    birdsLabel: "Aves",
    addFlockButton: "Agregar lote",

    // Edit-flock dialog
    editFlockDialogTitle: "Editar lote",
    editNameLabel: "Editar nombre",
    editBreedLabel: "Editar raza",
    editPlacedLabel: "Editar fecha de colocación",
    editCountLabel: "Editar cantidad de aves",

    // Show-archived toggle
    showArchivedLabel: "mostrar {{count}} archivado(s)",

    noFlocksMessage: "Aún no hay lotes.",
    noFlocksMatch: "Ningún lote coincide — todos están archivados por ahora.",

    // Flocks table
    nameHeader: "Nombre",
    breedHeader: "Raza",
    placedHeader: "Colocación",
    ageHeader: "Edad",
    birdsHeader: "Aves",
    statusHeader: "Estado",
    ageWeeksSuffix: "{{weeks}} sem",

    // Row actions
    editButton: "editar",
    depleteButton: "agotar",
    archiveButton: "archivar",
    reactivateButton: "reactivar",
    openLedgerButton: "aves",
    closeLedgerButton: "cerrar",

    // Deplete/archive confirm dialogs
    depleteConfirmTitle: "¿Agotar \"{{name}}\"?",
    depleteConfirmBody:
      "El lote deja de aceptar nuevos registros. El registro de fechas "
      + "pasadas (backfill) sigue funcionando.",
    depleteConfirmLabel: "Agotar lote",
    archiveConfirmTitle: "¿Archivar \"{{name}}\"?",
    archiveConfirmBody:
      "Desaparece de los selectores y del panel, y no acepta nada nuevo.",
    archiveConfirmLabel: "Archivar lote",

    // Bird ledger panel
    ledgerHeading: "Registro de aves — {{name}}",
    ledgerIntro: "Las filas de mortalidad provienen de los registros diarios enviados.",
    ledgerIntroAdminNote:
      " Registre los descartes aquí; use un ajuste negativo para corregir un "
      + "conteo incorrecto.",
    ledgerIntroWorkerNote: " Registrar descartes y ajustes requiere un administrador.",
    recordMovementButton: "Registrar movimiento",

    // Record-movement dialog
    recordMovementDialogTitle: "Registrar movimiento de aves",
    dateLabel: "Fecha",
    typeLabel: "Tipo",
    noteLabel: "Nota",
    recordButton: "Registrar",

    noMovementsMessage: "Aún no hay movimientos — el lote está en su conteo inicial.",

    // Movement ledger table
    ledgerDateHeader: "Fecha",
    ledgerTypeHeader: "Tipo",
    ledgerBirdsHeader: "Aves",
    ledgerNoteHeader: "Nota",
    loadMoreButton: "cargar más",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Settings screen. Keys mirror en.ts settings exactly, including the
  // {{cap}}/{{actualKb}}/{{limitKb}}/{{code}} placeholders and the <strong>
  // tag in logoSquareHint.
  settings: {
    eyebrow: "Configuración de la granja",
    heading: "Configuración de la granja",
    intro:
      "Cómo se llama esta granja, y la configuración regional, la zona "
      + "horaria y la moneda en que registra y lee su trabajo.",
    loadFailedMessage: "No se pudo cargar la configuración de la granja.",

    identityImagesHeading: "Identidad e imágenes",
    imageGuidanceHeading: "Guía de imágenes",

    // Logo panel
    logoSectionHeading: "Logotipo",
    logoAlt: "Logotipo actual de la granja",
    logoLoadingMessage: "Cargando el logotipo…",
    logoLoadFailedMessage: "No se pudo cargar el logotipo.",
    logoNoneMessage: "No hay logotipo configurado — la barra lateral muestra la marca de Cluckwork.",
    uploadLogoButton: "Subir un logotipo",
    replaceLogoButton: "Reemplazar el logotipo",
    removeLogoButton: "Quitar",
    logoRulesHint:
      "PNG, JPEG o WebP, de hasta {{cap}} y 4096 px por lado. No se aceptan "
      + "imágenes animadas. La imagen se guarda reescrita, sin los metadatos "
      + "de cámara ni ubicación.",
    logoSquareHint:
      "El logotipo se muestra pequeño en la barra lateral, más o menos con "
      + "la altura de una línea de texto. Tanto una marca simple como un "
      + "logotipo ancho se ven bien ahí. Lo que no funciona es una imagen "
      + "<strong>detallada</strong> — a ese tamaño se reduce a algo ilegible, "
      + "así que úsela en el banner de abajo. Un fondo transparente sobre un "
      + "diseño claro funciona mejor.",
    logoWorkingMessage: "Procesando…",
    logoUpdatedMessage: "Logotipo actualizado.",
    logoRemovedMessage: "Logotipo eliminado.",
    logoOversizeMessage: "Esa imagen pesa {{actualKb}} KB. El límite es {{limitKb}} KB.",
    removeLogoConfirmTitle: "¿Quitar el logotipo de la granja?",
    removeLogoConfirmBody:
      "La barra lateral vuelve a mostrar la marca de Cluckwork. Puede subir "
      + "otro en cualquier momento.",
    removeLogoConfirmLabel: "Quitar logotipo",

    // Banner panel (#179)
    bannerSectionHeading: "Banner",
    bannerAlt: "Banner actual de la granja",
    bannerLoadingMessage: "Cargando el banner…",
    bannerLoadFailedMessage: "No se pudo cargar el banner.",
    bannerNoneMessage: "No hay banner configurado — se omite la pantalla de bienvenida.",
    uploadBannerButton: "Subir un banner",
    replaceBannerButton: "Reemplazar el banner",
    removeBannerButton: "Quitar",
    bannerRulesHint:
      "PNG, JPEG o WebP, de hasta {{cap}} y 4096 px por lado. Se muestra a "
      + "tamaño completo en una pantalla de bienvenida tras iniciar sesión, "
      + "una vez por sesión — una imagen ancha o detallada funciona bien aquí, "
      + "a diferencia del logotipo pequeño de la barra lateral.",
    bannerWorkingMessage: "Procesando…",
    bannerUpdatedMessage: "Banner actualizado.",
    bannerRemovedMessage: "Banner eliminado.",
    bannerOversizeMessage: "Esa imagen pesa {{actualKb}} KB. El límite es {{limitKb}} KB.",
    removeBannerConfirmTitle: "¿Quitar el banner de la granja?",
    removeBannerConfirmBody:
      "La pantalla de bienvenida se omite hasta que se suba otro banner.",
    removeBannerConfirmLabel: "Quitar banner",

    // Localization form
    localizationSectionHeading: "Localización",
    countingSalesSectionHeading: "Conteo y ventas",
    dateTimeFormatsSectionHeading: "Formatos de fecha y hora",
    farmNameLabel: "Nombre de la granja",
    timezoneLabel: "Zona horaria",
    timezoneUnknownWarning:
      "Este navegador no reconoce esa zona horaria, así que las fechas aquí "
      + "seguirían al dispositivo en lugar de a la granja. Elija una de la lista.",
    localeLabel: "Configuración regional",
    currencyLabel: "Moneda",
    currencyLockedNote:
      "La moneda está fija en {{code}}: esta granja ya registró montos en "
      + "ella. El dinero registrado nunca se vuelve a valorar, así que "
      + "cambiar esto dejaría cada total guardado con otro significado.",
    unitSystemLabel: "Sistema de unidades",
    defaultStepperUnitLabel: "Unidad de conteo de la entrada diaria",
    defaultStepperUnitHint:
      "Cuánto cuentan los botones +/− de la entrada diaria para todos en esta granja — "
      + "por ejemplo Tray para contar por bandeja (30 huevos) en lugar de huevo por huevo. "
      + "Cada persona puede elegir la suya en su pantalla de Cuenta.",
    workerSaleAllocationPolicyLabel: "Asignación de ventas del trabajador",
    workerSaleAllocationPolicyHint:
      "Controla de qué lotes de huevo puede tomar stock la venta de un "
      + "Trabajador restringido. Solo parvadas asignadas es el valor "
      + "predeterminado; los propietarios pueden optar por todas "
      + "las parvadas de la granja.",
    // #727
    maxDiscountPercentLabel: "Descuento máximo",
    maxDiscountPercentHint:
      "El mayor descuento que un usuario de Ventas o Trabajador puede poner en una "
      + "línea de venta, como porcentaje entero del precio de lista de esa línea. "
      + "Déjelo en blanco para no poner límite. 0 no es lo mismo que en blanco: "
      + "significa que el personal de ventas no puede dar ningún descuento. Un "
      + "propietario o gerente siempre puede confirmar un pedido que lo supere.",
    firstDayOfWeekLabel: "Primer día de la semana",
    followLocaleOption: "Seguir la configuración regional",
    paletteLegend: "Paleta de la granja",
    paletteHint:
      "El color de acento para todos en esta granja. Cada persona sigue "
      + "eligiendo el modo claro o nocturno por sí misma.",
    palettePreviewHint: "Vista previa. Seleccione {{save}} para conservar esta paleta.",
    paletteAubergine: "Berenjena",
    paletteForest: "Bosque",
    paletteSlate: "Pizarra",
    paletteTerracotta: "Terracota",
    dateFormatLabel: "Formato de fecha",
    timeFormatLabel: "Formato de hora",
    customFormatOption: "Personalizado…",
    customDateFormatLabel: "Formato de fecha personalizado",
    customTimeFormatLabel: "Formato de hora personalizado",
    savingButton: "Guardando…",
    saveButton: "Guardar configuración",
    effectNote:
      "La zona horaria se aplica en todas partes en cuanto se guarda. La "
      + "configuración regional, el sistema de unidades y los formatos "
      + "personalizados se registran contra la granja y determinarán cómo "
      + "se muestran los montos, las fechas y las medidas una vez que ese "
      + "formato esté disponible.",
    saveScopeNote: "Las acciones sobre las imágenes son independientes de Guardar configuración.",
    savedMessage: "Configuración guardada.",

    // Imperative messages
    versionConflictMessage:
      "Otra persona cambió esta configuración mientras esta pantalla "
      + "estaba abierta. Vuelva a cargar la página e inténtelo de nuevo.",
    saveReadBackFailedMessage:
      "Guardado. Esta pantalla no pudo volver a leer la configuración — "
      + "vuelva a cargar la página antes de guardar de nuevo.",
    refreshFailedMessage:
      "Guardado. El resto de la aplicación no pudo detectar el cambio — "
      + "vuelva a cargar la página para asegurarse de que se aplicó en "
      + "todas partes.",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Users screen. Keys mirror en.ts users exactly, including the
  // {{label}}/{{email}}/{{role}} placeholders.
  users: {
    heading: "Usuarios",
    entitySingular: "Usuario",
    newUserButton: "Nuevo usuario",
    roleDescription:
      "Los trabajadores registran el trabajo del día (opcionalmente "
      + "limitado a los lotes asignados). Los gerentes además corrigen, "
      + "anulan y administran los catálogos operativos. Ventas gestiona clientes, pedidos y pagos. "
      + "Solo lectura ve existencias, historial e informes. Administrador "
      + "(propietario) hace todo, incluida la Configuración de la granja, la identidad visual y los usuarios.",

    // Create-user dialog
    emailFieldLabel: "Correo electrónico *",
    passwordFieldLabel: "Contraseña (mín. 12 caracteres) *",
    nameFieldLabel: "Nombre",
    roleFieldLabel: "Rol",
    adminRoleOption: "{{label}} (propietario)",
    createUserButton: "Crear usuario",

    // #308/#360 — re-confirmación de contraseña (machine-drafted, pending native review)
    stepUpFieldLabel: "Su contraseña actual *",
    // #1279 — the step-up dialogs' code field; the full auth:secondFactorCode
    // label does not fit there at 390px. The field adds its own asterisk.
    stepUpCodeFieldLabel: "Código de la app o de recuperación",

    // Users table
    emailColumnHeader: "Correo electrónico",
    nameColumnHeader: "Nombre",
    roleColumnHeader: "Rol",
    statusColumnHeader: "Estado",
    editButton: "editar",
    resetPasswordButton: "contraseña",
    changeRoleButton: "rol",
    changeRoleSubmitButton: "Cambiar rol",
    changeEmailButton: "cambiar correo",
    changeEmailSubmitButton: "Cambiar correo",
    flocksButton: "lotes",
    disabledBadge: "Deshabilitado",
    disableButton: "deshabilitar",
    enableButton: "habilitar",

    // Flock-access dialog
    flockAccessTitle: "Acceso a lotes — {{email}}",
    flockAccessHint:
      "Sin asignaciones = el trabajador puede registrar para cualquier "
      + "lote. La primera asignación lo limita solo a los lotes indicados.",
    noAssignmentsMessage: "Sin asignaciones — acceso a toda la cuenta.",
    removeAssignmentButton: "quitar",
    assignFlockButton: "Asignar lote",
    flockLabel: "Lote",
    selectFlockOption: "Seleccionar lote",
    doneButton: "Listo",
    // #612
    retainedAssignmentsHint:
      "Esta persona ya no es un Trabajador sencillo, así que estas "
      + "asignaciones de lote retenidas no afectan su acceso. Aún pueden quitarse.",
    inactiveAssignmentLabel: "inactivo",
    assignmentsWorkerOnlyHint: "Las asignaciones de lote solo aplican a un Trabajador sencillo.",
    farmWideAssignmentLabel: "toda la granja",
    assignmentFlockUnavailable: "Este lote ya no está disponible.",

    // Edit-user dialog
    editUserTitle: "Editar usuario — {{email}}",
    clearNameHint: "Deje en blanco para borrar el nombre.",

    // Set-password dialog
    setPasswordTitle: "Establecer contraseña — {{email}}",
    passwordDialogHint:
      "No necesita la contraseña actual. Al establecerla se cierra la "
      + "sesión en todos los dispositivos — comunique la nueva contraseña "
      + "directamente.",
    newPasswordFieldLabel: "Nueva contraseña (mín. 12 caracteres) *",
    confirmPasswordFieldLabel: "Confirmar nueva contraseña *",
    setPasswordButton: "Establecer contraseña",

    // Change-role dialog
    changeRoleTitle: "Cambiar rol — {{email}}",
    roleDialogHint:
      "Cambiar el rol de alguien cierra su sesión en todos los "
      + "dispositivos. No se puede degradar al último propietario de la "
      + "cuenta, y no puede cambiar su propio rol — pida a otro propietario.",

    changeEmailTitle: "Cambiar correo — {{email}}",
    changeEmailHint:
      "Esta dirección se convierte de inmediato en el próximo inicio de sesión del usuario y sus sesiones abiertas terminan. "
      + "No se envía ningún correo de confirmación.",
    loginEmailFieldLabel: "Correo de inicio de sesión",
    duplicateEmailMessage: "Ya existe un usuario con este correo electrónico.",
    lastOwnerEmailMessage: "Agregue un segundo propietario antes de cambiar su propio correo de inicio de sesión.",

    // #356 — el diálogo único de deshabilitar/habilitar (machine-drafted,
    // pending native review): el diálogo mismo ES la confirmación.
    disableStepUpTitle: "Deshabilitar — {{email}}",
    enableStepUpTitle: "Habilitar — {{email}}",
    disableSubmitButton: "Deshabilitar",
    enableSubmitButton: "Habilitar",
    disableWarningBody:
      "Se cerrará su sesión en todos los dispositivos de inmediato y no "
      + "podrá volver a iniciar sesión hasta que usted lo vuelva a habilitar.",
    disableReasonFieldLabel: "Motivo (opcional)",

    // Imperative messages
    createSuccessMessage: "Cuenta de {{role}} creada para {{email}}.",
    passwordMismatchMessage: "Las contraseñas no coinciden.",
    passwordSetMessage: "Contraseña establecida para {{email}}. Se cerró la sesión en todos los dispositivos.",
    updatedMessage: "Se actualizó {{email}}.",
    roleChangedMessage: "{{email}} ahora es {{role}}.",
    emailChangedMessage: "El correo de inicio de sesión cambió a {{email}}.",
    userDisabledMessage: "{{email}} ha sido deshabilitado.",
    userEnabledMessage: "{{email}} ha sido vuelto a habilitar.",

    twoFactorField: "Autenticación en dos pasos",
    twoFactorOnBadge: "Activada",
    twoFactorOffBadge: "Desactivada",
    resetTwoFactorButton: "restablecer dos pasos",
    resetTwoFactorTitle: "¿Restablecer la autenticación en dos pasos?",
    resetTwoFactorSubmitButton: "Restablecer dos pasos",
    resetTwoFactorWarningBody:
      "Su aplicación de autenticación y sus códigos de recuperación dejan de funcionar, y se cierra su "
      + "sesión en todos los dispositivos y apps conectadas. En su próximo inicio de sesión usará solo "
      + "su contraseña y podrá volver a configurar la autenticación en dos pasos.",
    confirmItsYouHeading: "Confirme que es usted",
    signedInAsCaption: "Sesión iniciada como {{email}}",
    twoFactorResetMessage: "Se restableció la autenticación en dos pasos de {{email}}.",
    // Either factor reset whose target is gone (a 404).
    userNotFoundError: "No se encontró este usuario. Recargue la página.",
    // #1284 — an Owner removes another user's passkeys (#1283 "Users A").
    passkeysField: "Llaves de acceso",
    passkeysNone: "Ninguna",
    passkeysRegistered_one: "{{count}} registrada",
    passkeysRegistered_other: "{{count}} registradas",
    removePasskeysButton: "quitar llaves de acceso",
    // {{name}} is the target's display name, else their email, DATA.
    removePasskeysTitle: "¿Quitar las llaves de acceso de {{name}}?",
    removePasskeysSubmitButton: "Quitar llaves de acceso",
    removePasskeysWarningBody_one:
      "Quitar su llave de acceso. Terminan todas las sesiones y aplicaciones conectadas de este usuario, incluido su dispositivo actual.",
    removePasskeysWarningBody_other:
      "Quitar las {{count}} llaves de acceso. Terminan todas las sesiones y aplicaciones conectadas de este usuario, incluido su dispositivo actual.",
    removePasskeysNote:
      "Su aplicación de autenticación y sus códigos de recuperación se mantienen. Restablecer la autenticación en dos pasos es una acción aparte.",
    passkeysRemovedMessage: "Se quitaron las llaves de acceso de {{email}}. Terminaron todas las sesiones y aplicaciones conectadas de este usuario.",
    ownPasskeysHint: "Administre sus propias llaves de acceso en Cuenta / Seguridad.",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Expenses screen. Keys mirror en.ts expenses exactly, including the
  // {{name}}/{{count}}/{{amount}}/{{code}}/{{date}}/{{description}}
  // placeholders.
  expenses: {
    intro: "Registre los costos de la granja, revise el total del período, gestione categorías y corrija el historial de auditoría.",
    ledgerCaption: "Las correcciones conservan la procedencia",
    contextLabel: "Contexto de gastos",
    periodHeading: "Total del período",
    ledgerHeading: "Registro de gastos",
    wholePeriod: "Todo el período filtrado, incluidas las filas aún no cargadas.",
    title: "Gastos",
    addButton: "Agregar gasto",
    detailsDialogTitle: "{{date}} · {{description}}",
    filtersTitle: "Filtros",
    rangeChip: "{{from}} – {{to}}",

    // Imperative messages
    expenseRecordedMessage: "Gasto registrado.",
    expenseCorrectedMessage: "Gasto corregido.",
    conflictRebindMessage:
      "Este gasto fue cambiado por otra persona — el formulario ahora "
      + "muestra los valores más recientes; vuelva a aplicar su corrección.",
    categoryCreatedMessage: "Categoría creada.",
    categoryDeactivatedMessage: "Categoría \"{{name}}\" desactivada.",
    categoryReactivatedMessage: "Categoría \"{{name}}\" reactivada.",

    // Amount-parsing validation
    enterValidAmount: "Ingrese un monto válido.",
    noDecimalPlaces: "Esta moneda no tiene decimales.",
    atMostDecimals: "Como máximo {{count}} decimales para esta moneda.",
    enterAmountGreaterThanZero: "Ingrese un monto mayor que cero.",

    // Filters
    fromLabel: "Desde",
    toLabel: "Hasta",
    categoryLabel: "Categoría",
    allCategoriesOption: "Todas las categorías",
    hideCategoriesButton: "ocultar categorías",
    manageCategoriesButton: "Gestionar categorías",
    periodTotalLabel: "Total de este período: {{amount}}",

    // Category-management panel
    categoriesHeading: "Categorías de gastos",
    newCategoryButton: "Nueva categoría",
    newCategoryDialogTitle: "Nueva categoría de gasto",
    categoryNameLabel: "Nombre de la categoría",
    addCategoryButton: "Agregar categoría",
    deactivatedSuffix: " (desactivada)",
    deactivateButton: "desactivar",
    reactivateButton: "reactivar",
    noCategoriesMessage: "Aún no hay categorías — agregue una arriba.",

    // Record-expense form
    recordExpenseHeading: "Registrar un gasto",
    dateLabel: "Fecha",
    pickOption: "— elegir —",
    descriptionLabel: "Descripción",
    amountLabel: "Monto ({{code}})",
    flockOptionalLabel: "Lote (opcional)",
    noneOption: "— ninguno —",
    // #512 T038 — the row-owned flock's exact read failed (machine draft,
    // pending native review).
    flockUnavailable: "El lote de este gasto ya no está disponible.",
    noteOptionalLabel: "Nota (opcional)",
    recordExpenseButton: "Registrar gasto",
    addCategoryFirstMessage: "Agregue una categoría primero — todo gasto necesita una.",

    // Correct-expense dialog
    correctExpenseDialogTitle: "Corregir gasto",
    correctExpenseDialogTitleWithExpense: "Corregir — {{date}}, {{description}}",
    saveCorrectionButton: "Guardar corrección",

    // Expenses table
    noExpensesMessage: "Aún no se han registrado gastos.",
    noExpensesMatch: "Ningún gasto coincide con estos filtros.",
    showAllTimeButton: "Ver todo el historial",
    dateHeader: "Fecha",
    categoryHeader: "Categoría",
    descriptionHeader: "Descripción",
    amountHeader: "Monto",
    flockHeader: "Lote",
    noteHeader: "Nota",
    correctButton: "corregir",
    loadMoreButton: "cargar más",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Customers screen. Keys mirror en.ts customers exactly (no placeholders
  // in this namespace).
  customers: {
    title: "Clientes",
    entitySingular: "Cliente",
    newCustomerButton: "Nuevo cliente",

    // Create-customer dialog
    nameFieldLabel: "Nombre *",
    phoneFieldLabel: "Teléfono *",
    emailFieldLabel: "Correo electrónico",
    addressFieldLabel: "Dirección",
    noteFieldLabel: "Nota",
    addCustomerButton: "Agregar cliente",

    // Edit-customer dialog (#625)
    editButton: "editar",
    editCustomerTitle: "Editar {{name}}",

    // Imperative messages
    loadCustomersErrorMessage: "No se pudieron cargar los clientes.",
    loadBalancesErrorMessage: "No se pudieron cargar los saldos de los clientes.",

    // Customers table
    noCustomersMessage: "Aún no hay clientes.",
    nameHeader: "Nombre",
    phoneHeader: "Teléfono",
    emailHeader: "Correo electrónico",
    addressHeader: "Dirección",
    noteHeader: "Nota",
    outstandingHeader: "Pendiente",
    loadMoreButton: "cargar más",
  },

  // machine-drafted (#182) — pending native review. Task 28 (B5): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // History screen. Keys mirror en.ts history exactly, including the
  // {{status}}/{{date}}/{{flock}}/{{total}}/{{mortality}}/{{reason}}/{{time}}
  // placeholders. "Daily entry page" (noEntriesMatch) is kept in English,
  // matching the existing sales.addCustomerFirst precedent of leaving an
  // unexternalized screen's name untranslated until dailyEntry itself is
  // added to TRANSLATED_NAMESPACES.
  history: {
    contextLabel: "Contexto del historial cargado",
    windowLabel: "Período",
    allDates: "Todas las fechas",
    loadedRecords: "Registros cargados",
    reconciliation: "Conciliación",
    reconciliationLine: "{{total}} recolectados − {{cracked}} rotos − {{dirty}} sucios − {{discarded}} descartados = {{sellable}} vendibles {{comparison}} {{graded}} clasificados",
    loadingTitle: "Historial",
    title: "Historial de entradas diarias",

    intro:
      "Las entradas presentadas y bloqueadas se pueden ajustar o anular "
      + "aquí — las existencias y el registro de aves se actualizan "
      + "automáticamente; los huevos ya vendidos nunca se modifican. "
      + "Siempre se requiere un motivo.",

    concurrentConflictMessage:
      "Esta entrada acaba de cambiar en otro lugar — la lista se ha vuelto a cargar; vuelva a intentarlo.",
    loadFlocksGradesFailed: "No se pudieron cargar los lotes/grados.",
    loadEntriesFailed: "No se pudieron cargar las entradas.",
    conflictRebindMessage:
      "Esta entrada fue cambiada por otra persona — el formulario muestra "
      + "los valores más recientes; vuelva a aplicar su corrección.",
    nothingToAdjustMessage: "Esta entrada ahora está {{status}} — no queda nada por ajustar.",
    conflictRebindFailedMessage:
      "Esta entrada fue cambiada por otra persona y no se pudieron cargar "
      + "sus valores más recientes — cierre el formulario y vuelva a intentarlo.",
    gradesMustReconcileMessage:
      "Las cantidades clasificadas deben ser iguales al total de huevos menos los agrietados, sucios y "
      + "descartados.",
    entryAdjustedMessage: "Entrada ajustada — las existencias y el registro de aves se actualizaron para coincidir.",
    voidConfirmTitle: "¿Anular la entrada del {{date}} para {{flock}}?",
    voidConfirmBody:
      "Sus lotes de huevos quedan vacíos y sus muertes se revierten. La "
      + "entrada se conserva como Anulada. Se rechaza si alguno de sus "
      + "huevos ya fue vendido.",
    voidConfirmLabel: "Anular entrada",
    entryVoidedMessage: "Entrada anulada — sus lotes de huevos quedaron vacíos y sus muertes se revirtieron.",
    voidConflictMessage:
      "Esta entrada fue cambiada por otra persona — revise la lista y vuelva a intentarlo.",

    // Filters
    flockLabel: "Lote",
    allFlocksOption: "Todos los lotes",
    fromLabel: "Desde",
    toLabel: "Hasta",
    rowFlockUnavailable: "Este lote ya no está disponible.",

    // Adjust dialog
    detailsDialogTitle: "{{date}} · {{flock}}",
    adjustDialogTitle: "Ajustar entrada",
    adjustDialogTitleWithEntry: "Ajustar — {{date}}, {{flock}}",
    previouslyAdjusted:
      "Ajustado anteriormente (total {{total}}, mortalidad {{mortality}} — \"{{reason}}\").",
    // Los dos pasos, las etiquetas de conteo y el chip de conciliación vienen
    // del espacio `dailyEntry` (mismo formulario).
    inactiveGradeSuffix: " (inactivo)",
    reasonLabel: "Motivo *",
    saveAdjustmentButton: "Guardar ajuste",

    noEntriesMatch: "Ninguna entrada coincide — registre una en la página Daily entry.",
    noEntriesMessage: "Aún no hay entradas — registre una en la página Daily entry.",

    // Entries table
    dateHeader: "Fecha",
    flockHeader: "Lote",
    statusHeader: "Estado",
    totalHeader: "Total",
    // NOTE (flag for native review): "cr/di/ds" abbreviates the English
    // cracked/dirty/discarded; re-abbreviated here to the initials of the
    // Spanish words (ag/su/de) — confirm this reads clearly as a
    // table-header abbreviation.
    lossesHeader: "Pérdidas (ag/su/de)",
    // #396 — machine-drafted, pending native review (#182).
    conditionHeader: "Con defecto",
    mortalityHeader: "Mortalidad",
    gradedHeader: "Clasificado",
    editButton: "editar",
    adjustButton: "ajustar",
    voidButton: "anular",
    loadMoreButton: "cargar más",
    rowSummary: "<strong>{{total}}</strong> total · <strong>{{losses}}</strong> pérdidas · <strong>{{deaths}}</strong> muertes",
    rowSummary_one: "<strong>{{total}}</strong> total · <strong>{{losses}}</strong> pérdidas · <strong>{{deaths}}</strong> muerte",

    // Entry-status pills
    statusVoided: "Anulado",
    statusAdjusted: "Ajustado",
    statusLocked: "Bloqueado",
    lockedAt: "Bloqueado {{time}}",
    statusSubmitted: "Presentado",
    statusDraft: "Borrador",
  },

  // machine-drafted (#182) — pending native review. Task 28 (B5): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Reports screen. Keys mirror en.ts reports exactly, including the
  // {{count}}/{{revenue}}/{{paid}}/{{outstanding}}/{{total}}/{{expenses}}/
  // {{profit}} placeholders and the <strong> tag in profitLine.
  reports: {
    previousPercent_one: "{{value}}% frente al {{days}} día anterior",
    previousPercent_other: "{{value}}% frente a los {{days}} días anteriores",
    previousPoints_one: "{{value}} pp frente al {{days}} día anterior",
    previousPoints_other: "{{value}} pp frente a los {{days}} días anteriores",
    revenueRowLabel: "Ingresos",
    eggsSoldRowLabel: "Huevos vendidos",
    title: "Informes",
    fromLabel: "Desde",
    toLabel: "Hasta",
    // #1308 — machine-drafted, pending native review (#182). Las palabras que
    // usan la ayuda y el glosario para las dos pestañas (#688).
    productionTab: "Producción",
    moneyTab: "Dinero",

    productionHeading: "Producción diaria",
    productionCaption: "Detalle auditable sin procesar",
    gradeUnit: "huevos",
    dateHeader: "Fecha",
    eggsHeader: "Huevos",
    lossesHeader: "Pérdidas (ag/su/de)",
    sellableHeader: "Vendible",
    // #1297 — machine-drafted, pending native review (#182). Reuses the page's
    // own words for the two tiles the rates belong to.
    sellablePctHeader: "Vendible %",
    lossPctHeader: "Pérdidas %",
    // #396 — huevos rajados/sucios que pasaron a inventario en vez de perderse.
    // Machine-drafted, pending native review (#182).
    conditionHeader: "Con defecto",
    deathsHeader: "Muertes",
    henDaysHeader: "Días-gallina",
    recordedHenDaysHeader: "Registrados",
    ratedEggsHeader: "Huevos contados",
    henDayPctHeader: "% días-gallina",
    henDayOver100: "Más del 100 %: se registraron más huevos que aves en el registro de aves. Revise el recuento de aves de los lotes.",
    periodRowLabel: "Período",
    gradeTotalsLabel: "Totales por clasificación registrados",
    // #1299 — machine-drafted, pending native review (#182). Reuses the page's
    // own words: "lote" is the established nav/dailyEntry word, "Pérdidas" the
    // losses tile's.
    flockHeading: "Por lote",
    flockCaption: "Lotes que registraron en el rango",
    flockHeader: "Lote",
    flockLossesHeader: "Pérdidas",
    // #1299 — "Colocación" is the established word for the placement date
    // (es.ts placedLabel/placedHeader).
    flockPlacedLabel: "Colocación",
    // #1308 — machine-drafted, pending native review (#182). {{count}} is the
    // number of flocks that filed in the range; also passed for plural
    // selection and deliberately not rendered (as salesSummary).
    showAllFlocksButton: "Mostrar todos ({{count}})",

    moneyHeading: "Dinero",
    salesSummary:
      "{{confirmed}} pedido(s) confirmado(s) — ingresos {{revenue}}, pagado {{paid}}, pendiente {{outstanding}}",
    salesVoidedSuffix: " ({{voided}} anulado(s))",
    expensesRowLabel: "Gastos",
    expensesNone: "sin registrar",
    expensesTotalSuffix: " — total {{total}}",
    // #1298 — machine-drafted, pending native review (#182). {{total}} is
    // profit.feedCostMinorUnits, pre-formatted (DATA).
    feedCostPerDozenRowLabel: "Costo de alimento por docena",
    feedCostLine: "{{total}} de alimento registrado en el rango",
    profitRowLabel: "Ganancia (básica)",
    profitLine: "ingresos {{revenue}} − gastos {{expenses}} = <strong>{{profit}}</strong>",
    profitFootnote:
      "La ganancia \"básica\" es el ingreso confirmado menos los gastos "
      + "registrados — sin costo de bienes vendidos ni valoración de inventario.",
  },

  // machine-drafted (#182) — pending native review. Task 29 (B5): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Audit screen. Keys mirror en.ts audit exactly (no placeholders in this
  // namespace — the action/entity table cells route through the already-
  // translated enums:auditAction.*/entityType.* labels, not this namespace).
  audit: {
    eyebrow: "Registro de solo lectura",
    heading: "Registro de auditoría",
    intro:
      "Todo cambio correctivo, destructivo o de configuración — quién lo "
      + "hizo, cuándo y por qué. Las filas se escriben junto con el cambio "
      + "mismo y nunca se editan.",
    scopedHeading: "Historial de {{entityType}}",
    scopedHeadingFallback: "Historial del registro",
    utcTimestampsCaption: "Marcas de tiempo UTC",
    scopeRetainedCaption: "El alcance del registro se conserva al borrar los filtros",
    previewRecordHistoryLabel: "Vista previa del historial de un registro",
    connectedAppsOnlyLabel: "Solo acciones mediante aplicaciones conectadas",
    viaConnectedApp: "mediante {{app}}",
    unnamedConnectedApp: "una aplicación sin nombre",
    selectedConnectedApp: "la aplicación seleccionada",
    showOnlyAppButton: "Mostrar solo {{app}}",
    showOnlyThisAppButton: "Mostrar solo esta aplicación",
    connectedAppPivotCaption: "Se muestran solo las acciones mediante {{app}}.",
    entityTypeFilterLabel: "Tipo de registro",
    allEntityTypesOption: "Todos los tipos",
    actionFilterLabel: "Acción",
    allActionsOption: "Todas las acciones",
    detailsHeader: "Detalles",
    closeInspector: "Cerrar inspector",
    detailsAtList: "a precio de lista {{amount}}",
    detailsAtPrice: "a {{amount}}",
    detailsListParen: "(lista {{amount}})",
    detailsNoListPrice: "(sin precio de lista)",
    // #756 — coincide exactamente con sales:discountReasonSummary(WithNote)
    // para nombrar el mismo control de la misma forma en ambas pantallas.
    detailsDiscountReason: "Motivo del descuento: {{reason}}",
    detailsDiscountReasonWithNote: "Motivo del descuento: {{reason}} ({{note}})",
    fromLabel: "Desde",
    toLabel: "Hasta",
    emptyMessage: "Aún no hay eventos de auditoría.",
    scopedEmptyMessage: "Aún no hay eventos de auditoría para este registro.",
    filteredEmptyMessage: "Ningún evento de auditoría coincide con estos filtros.",
    recordTypeEmptyMessage: "Ningún evento de auditoría de este tipo de registro coincide con estos filtros.",
    scopedFilteredEmptyMessage: "Ningún evento de auditoría de este registro coincide con estos filtros.",
    loadMoreButton: "cargar más",
  },

  // machine-drafted (#182) — pending native review. Task 30 (B5): new
  // namespace, backfilling es so Spanish mode renders translated text on the
  // Export screen. Keys mirror en.ts export exactly (no placeholders in this
  // namespace). The "dataset.<slug>" keys are DISPLAY labels for the dataset
  // picker (the wire value stays the raw slug) — translated to natural
  // Spanish per the task brief.
  export: {
    eyebrow: "Los datos de su granja",
    heading: "Exportar",
    intro:
      "Descargue los datos de su cuenta como archivos CSV — una copia de "
      + "seguridad manual que puede guardar donde quiera. Los valores "
      + "monetarios se exportan en unidades menores (centavos) con su "
      + "moneda, exactamente como se almacenan.",

    fullBackupHeading: "Copia de seguridad completa",
    fullBackupButton: "Descargar copia de seguridad completa (zip)",
    fullBackupHint: "Un zip con todos los conjuntos de datos a continuación más un manifiesto de recuentos de filas.",
    preparingButton: "Preparando…",

    singleDatasetsHeading: "Conjuntos de datos individuales",
    datasetHint: "Seleccione un conjunto de datos. La copia de seguridad completa sigue disponible arriba.",
    datasetLabel: "Conjunto de datos",
    downloadCsvButton: "Descargar CSV",

    "dataset.flocks": "Parvadas",
    "dataset.bird-movements": "Movimientos de aves",
    "dataset.daily-entries": "Entradas diarias",
    "dataset.daily-entry-grades": "Grados de entradas diarias",
    "dataset.egg-grades": "Grados de huevo",
    "dataset.egg-lots": "Lotes de huevo",
    "dataset.customers": "Clientes",
    "dataset.sales-orders": "Pedidos de venta",
    "dataset.sales-order-items": "Artículos de pedidos de venta",
    "dataset.sales-order-allocations": "Asignaciones de pedidos de venta",
    "dataset.payments": "Pagos",
    "dataset.inventory-items": "Artículos de inventario",
    "dataset.inventory-lots": "Lotes de inventario",
    "dataset.inventory-movements": "Movimientos de inventario",
    "dataset.feed-usages": "Usos de alimento",
    "dataset.water-usages": "Usos de agua",
    "dataset.expense-categories": "Categorías de gastos",
    "dataset.expenses": "Gastos",
    "dataset.egg-inventory-movements": "Movimientos de inventario de huevo",
    "dataset.audit-events": "Eventos de auditoría",
  },

  // machine-drafted (#182) — pending native review. Task 25c (B4): new
  // namespace, backfilling es for the closed-vocabulary enum labels
  // (status/role/waterSource/waterUnit/gradeType/inventoryCategory/
  // inventoryMovement/flockMovement/stockMovement/unitSystem/weekday)
  // consumed through enums.ts, so Settings' unit-system/weekday pickers and
  // Users' role values render translated text too. Keys mirror en.ts enums
  // exactly (flat "family.RawValue" strings, keySeparator:false — see
  // en.ts's enums header comment). waterUnit.L/waterUnit.gal are left as the
  // literal unit symbols (unchanged across en/es/tl), matching en's own
  // comment.
  enums: {
    // status
    "status.Active": "Activo",
    "status.Inactive": "Inactivo",
    "status.Draft": "Borrador",
    "status.Submitted": "Presentado",
    "status.Locked": "Bloqueado",
    "status.ManagerAdjusted": "Ajustado",
    "status.Voided": "Anulado",
    "status.Confirmed": "Confirmado",
    "status.Shipped": "Enviado",
    "status.Invoiced": "Facturado",
    "status.Cancelled": "Cancelado",
    "status.Depleted": "Agotado",
    "status.Archived": "Archivado",

    // role
    "role.Worker": "Trabajador",
    "role.Admin": "Administrador",
    "role.Manager": "Gerente",
    "role.Sales": "Ventas",
    "role.ReadOnly": "Solo lectura",

    // discount reason (SalesPage confirm dialog) — DiscountReasonCode.
    "discountReason.Volume": "Volumen",
    "discountReason.DamagedStock": "Mercancía dañada",
    "discountReason.LongStandingCustomer": "Cliente de larga trayectoria",
    "discountReason.ManagerApproved": "Aprobado por el gerente",
    "discountReason.Other": "Otro",

    // list price basis (SalesPage) — ListPriceBasis.
    "listPriceBasis.Recorded": "Precio de lista registrado",
    "listPriceBasis.ProductUnpriced": "Sin precio de lista",
    "listPriceBasis.PreDating": "Precio de lista no registrado",

    // water source
    "waterSource.Well": "Pozo",
    "waterSource.Municipal": "Municipal",
    "waterSource.Tank": "Tanque",
    "waterSource.Other": "Otro",

    // water unit — symbols, unchanged
    "waterUnit.L": "L",
    "waterUnit.gal": "gal",

    // grade type
    "gradeType.Size": "Tamaño",
    "gradeType.Quality": "Calidad",
    "gradeType.Custom": "Personalizado",

    // inventory category
    "inventoryCategory.Feed": "Alimento",
    "inventoryCategory.Supplement": "Suplemento",
    "inventoryCategory.Additive": "Aditivo",
    "inventoryCategory.Medication": "Medicamento",
    "inventoryCategory.Vaccine": "Vacuna",
    "inventoryCategory.Packaging": "Empaque",
    "inventoryCategory.Bedding": "Cama",
    "inventoryCategory.Sanitation": "Saneamiento",
    "inventoryCategory.EquipmentPart": "Pieza de equipo",
    "inventoryCategory.Other": "Otro",

    // inventory movement type
    "inventoryMovement.Purchase": "Compra",
    "inventoryMovement.Usage": "Uso",
    "inventoryMovement.Adjustment": "Ajuste",
    "inventoryMovement.Discard": "Desecho",

    // flock (bird) movement type
    "flockMovement.Mortality": "Mortalidad",
    "flockMovement.Cull": "Descarte",
    "flockMovement.Adjustment": "Ajuste",

    // egg stock movement type
    "stockMovement.Production": "Producción",
    "stockMovement.Sale": "Venta",
    "stockMovement.Adjustment": "Ajuste",
    "stockMovement.Discard": "Desecho",
    "stockMovement.InternalUse": "Uso interno",
    "stockMovement.Transfer": "Transferencia",
    "stockMovement.Reconciliation": "Conciliación",
    "stockMovement.Void": "Anulado",

    // unit system
    "unitSystem.Metric": "Métrico",
    "unitSystem.Imperial": "Imperial",

    // worker sale-allocation policy — #612
    "workerSaleAllocationPolicy.AssignedFlocksOnly": "Solo parvadas asignadas",
    "workerSaleAllocationPolicy.AllFarmFlocks": "Todas las parvadas de la granja",

    // weekday
    "weekday.Sunday": "Domingo",
    "weekday.Monday": "Lunes",
    "weekday.Tuesday": "Martes",
    "weekday.Wednesday": "Miércoles",
    "weekday.Thursday": "Jueves",
    "weekday.Friday": "Viernes",
    "weekday.Saturday": "Sábado",

    // machine-drafted (#182) — pending native review. Task 29 (B5): audit
    // action + entity type labels for AuditPage. Keys mirror en.ts exactly
    // (flat "auditAction.Entity.Verb" / "entityType.Value" strings,
    // keySeparator:false — see en.ts's auditAction header comment).
    "auditAction.DailyEntry.Adjust": "Entrada diaria ajustada",
    "auditAction.DailyEntry.Void": "Entrada diaria anulada",
    "auditAction.SalesOrder.Void": "Pedido de venta anulado",
    "auditAction.Payment.Void": "Pago anulado",
    "auditAction.Expense.Adjust": "Gasto ajustado",
    "auditAction.ExpenseCategory.Update": "Categoría de gasto actualizada",
    "auditAction.InventoryItem.Adjust": "Artículo de inventario ajustado",
    "auditAction.WaterUsage.Correct": "Uso de agua corregido",
    "auditAction.Flock.BirdMovement": "Movimiento de aves registrado",
    "auditAction.Flock.Update": "Lote actualizado",
    "auditAction.Flock.Deplete": "Lote agotado",
    "auditAction.Flock.Archive": "Lote archivado",
    "auditAction.Flock.Reactivate": "Lote reactivado",
    "auditAction.EggGrade.Update": "Grado de huevo actualizado",
    "auditAction.EggGrade.Activate": "Grado de huevo activado",
    "auditAction.EggGrade.Deactivate": "Grado de huevo desactivado",
    "auditAction.User.Create": "Usuario creado",
    "auditAction.User.Update": "Usuario actualizado",
    "auditAction.User.PasswordSet": "Contraseña establecida",
    "auditAction.User.PasswordChanged": "Contraseña cambiada",
    "auditAction.User.BreakGlassReset": "Restablecimiento de emergencia",
    "auditAction.User.RecoveryCodeUsed": "Código de recuperación usado",
    "auditAction.User.TwoFactorDisabled": "Autenticación en dos pasos desactivada",
    "auditAction.User.TwoFactorReset": "Autenticación en dos pasos restablecida",
    "auditAction.User.TwoFactorEnabled": "Autenticación en dos pasos activada",
    "auditAction.User.RecoveryCodesRegenerated": "Códigos de recuperación regenerados",
    "auditAction.User.PasskeyRegistered": "Llave de acceso añadida",
    "auditAction.User.PasskeyRenamed": "Llave de acceso renombrada",
    "auditAction.User.PasskeyRemoved": "Llave de acceso eliminada",
    "auditAction.User.PasskeysRemovedByOwner": "Llaves de acceso eliminadas por un Propietario",
    "auditAction.User.PasskeysCleared": "Llaves de acceso borradas por el operador",
    "auditAction.User.RoleChanged": "Rol cambiado",
    "auditAction.User.EmailChanged": "Correo de inicio de sesión cambiado",
    "auditAction.User.Disabled": "Usuario deshabilitado",
    "auditAction.User.Enabled": "Usuario habilitado",
    "auditAction.User.FlockAssign": "Lote asignado al usuario",
    "auditAction.User.FlockUnassign": "Lote desasignado del usuario",
    "auditAction.User.AppConnected": "Aplicación conectada",
    "auditAction.User.AppReconnected": "Aplicación conectada de nuevo",
    "auditAction.User.AppDisconnected": "Aplicación desconectada",
    "auditAction.Account.Export": "Datos exportados",
    "auditAction.Account.SetLogo": "Logotipo de la granja establecido",
    "auditAction.Account.RemoveLogo": "Logotipo de la granja eliminado",
    "auditAction.Account.SetBanner": "Banner de la granja establecido",
    "auditAction.Account.RemoveBanner": "Banner de la granja eliminado",
    "auditAction.Account.UpdateSettings": "Configuración de la granja actualizada",
    "auditAction.Account.Suspend": "Granja suspendida",
    "auditAction.Account.Reactivate": "Granja reactivada",
    "auditAction.Account.Provisioned": "Granja aprovisionada",
    "auditAction.Account.Rename": "Código de granja cambiado",
    "auditAction.Product.Create": "Producto creado",
    "auditAction.Product.Update": "Producto actualizado",
    "auditAction.Product.Activate": "Producto activado",
    "auditAction.Product.Deactivate": "Producto desactivado",
    "auditAction.EggUnitConversion.Update": "Conversión de unidad de huevo actualizada",
    "auditAction.EggLot.Movement": "Existencias dadas de baja / recontadas",
    "auditAction.Flock.Create": "Lote creado",
    "auditAction.DailyEntry.Create": "Registro diario creado",
    "auditAction.DailyEntry.Update": "Borrador de registro diario editado",
    "auditAction.DailyEntry.Submit": "Registro diario enviado",
    "auditAction.SalesOrder.AddItem": "Línea de pedido agregada",
    "auditAction.SalesOrder.UpdateItem": "Línea de pedido modificada",
    "auditAction.SalesOrder.RemoveItem": "Línea de pedido eliminada",
    "auditAction.SalesOrder.Create": "Pedido de venta creado",
    "auditAction.SalesOrder.Confirm": "Pedido de venta confirmado",
    "auditAction.SalesOrder.Cancel": "Pedido de venta cancelado",
    "auditAction.Expense.Create": "Gasto creado",
    "auditAction.FeedUsage.Create": "Alimento registrado",
    "auditAction.WaterUsage.Create": "Agua registrada",
    "auditAction.InventoryItem.Purchase": "Compra registrada",
    "auditAction.EggGrade.Create": "Grado de huevo creado",
    "auditAction.Customer.Create": "Cliente creado",
    "auditAction.Customer.Update": "Cliente actualizado",

    "entityType.Account": "Cuenta",
    "entityType.Customer": "Cliente",
    "entityType.DailyEntry": "Entrada diaria",
    "entityType.EggGrade": "Grado de huevo",
    "entityType.EggLot": "Lote de huevos",
    "entityType.EggUnitConversion": "Conversión de unidad de huevo",
    "entityType.Expense": "Gasto",
    "entityType.ExpenseCategory": "Categoría de gasto",
    "entityType.FarmLogo": "Logotipo de la granja",
    "entityType.FeedUsage": "Uso de alimento",
    "entityType.Flock": "Lote",
    "entityType.InventoryItem": "Artículo de inventario",
    "entityType.Payment": "Pago",
    "entityType.Product": "Producto",
    "entityType.SalesOrder": "Pedido de venta",
    "entityType.User": "Usuario",
    "entityType.WaterUsage": "Uso de agua",
  },

  // machine-drafted (#182) — pending native review. Task 32 (B6a): HelpPage
  // prose, getting-around through mistakes (INCLUDING the "Fixing mistakes"
  // table). Keys mirror en.ts help exactly, including every <strong>/<em> tag
  // — catalogParity enforces tag parity per key. Formal "usted" register,
  // matching the rest of this pack. Screen/feature names referenced in prose
  // (Entrada diaria, Historial, Ventas, etc.) are translated here, unlike the
  // older "kept in English" precedent noted at the top of this file — every
  // screen HelpPage references is already in TRANSLATED_NAMESPACES by now.
  // The glossary table (h3 id="glossary") is translated separately, near the
  // end of this block (Task 33, B6b) — tocGlossary above is just the rail's
  // link text.
  help: {
    eyebrow: "Guía del usuario",
    heading: "Ayuda",
    lead: "Cómo funciona Cluckwork, pantalla por pantalla — y cómo deshacer errores.",
    contentsAriaLabel: "Contenido de la ayuda",
    contentsEyebrow: "Contenido",
    // #657 — búsqueda, índice y glosario.
    searchLabel: "Buscar en la guía",
    searchPlaceholder: "Escriba un término o un tema",
    searchClear: "Borrar búsqueda",
    searchMatches: "Coincidencias para “{{query}}”: {{sections}} en la guía, {{terms}} en el glosario.",
    searchNoMatches: "Nada coincide con “{{query}}”.",
    searchShortcutHint: "Pulse / para buscar",
    openScreen: "Abrir {{screen}}",
    glossaryJumpAriaLabel: "Grupos del glosario",

    glossaryGroupGettingAround: "Moverse por la aplicación",
    glossaryGroupSigningIn: "Inicio de sesión y permisos",
    glossaryGroupFlocksEntry: "Parvadas y registro diario",
    glossaryGroupEggsStock: "Huevos, calidades y existencias",
    glossaryGroupSalesMoney: "Ventas y dinero",
    glossaryGroupSupplies: "Alimento, agua y suministros",
    glossaryGroupFarm: "Configuración e identidad de la granja",

    tocGettingAround: "Cómo moverse",
    tocDashboard: "Panel",
    tocSigningIn: "Iniciar sesión",
    tocDailyLoop: "El ciclo diario",
    tocRoles: "Quién puede hacer qué",
    tocDialogs: "Agregar y corregir",
    tocDailyEntry: "Entrada diaria",
    tocFlocks: "Lotes y aves",
    tocGrades: "Grados de huevo",
    tocProducts: "Productos",
    tocStock: "Existencias",
    tocInventory: "Suministros e inventario",
    tocFeed: "Alimento",
    tocWater: "Agua",
    tocSales: "Clientes y ventas",
    tocReports: "Informes",
    tocExpenses: "Gastos",
    tocHistory: "Historial",
    tocAudit: "Registro de auditoría",
    tocExport: "Exportar y respaldo",
    tocFarmSettings: "Configuración de la granja",
    tocFarmPalette: "Paleta de la granja",
    tocAccount: "Su cuenta",
    tocInstall: "Instalar en un teléfono",
    tocMistakes: "Corregir errores",
    tocGlossary: "Glosario",

    gettingAroundHeading: "Cómo moverse",
    gettingAroundSidebar:
      "En una computadora, cada pantalla está en la <strong>barra lateral</strong> de la izquierda, agrupada "
      + "por función.",
    gettingAroundTabs:
      "En un teléfono, Panel es la primera de cuatro <strong>pestañas en la parte inferior</strong>. Su rol "
      + "determina las otras tres. Los trabajadores también ven Registro diario y el personal de ventas ve "
      + "Ventas. Abra <strong>Más</strong> para ver las demás pantallas.",
    gettingAroundInspector:
      "En las listas de configuración, seleccione una fila para ver sus detalles debajo de la tabla. En un teléfono, las acciones de la fila están en este inspector. Use <strong>Cerrar inspector</strong> o Escape para volver a la lista completa. El foco regresa a esa fila.",
    gettingAroundPageLoading:
      "La primera vez que abra una pantalla después de iniciar o actualizar Cluckwork, puede aparecer "
      + "brevemente un mensaje de carga. La navegación sigue disponible mientras espera.",
    gettingAroundErrorScreen:
      "<strong>\"Algo salió mal\"</strong> significa que la aplicación capturó un error en lugar de "
      + "dejarlo en una página en blanco. Todo lo que ya había guardado está a salvo; lo que todavía estaba "
      + "escribiendo puede que deba ingresarlo de nuevo. Toque <strong>Recargar</strong>, o <strong>Volver "
      + "al panel</strong> e inténtelo de nuevo. Si sigue sucediendo, abra \"Detalles del error\" y envíe "
      + "una captura de pantalla.",
    gettingAroundWhereMessagesAppear:
      "El mensaje de algo que falló aparece <strong>donde está el trabajo</strong>. El fallo de un "
      + "formulario emergente aparece dentro de ese formulario, junto a los campos a los que se refiere, "
      + "así que un formulario que se niega a guardar siempre le dice por qué sin cerrarse. El fallo de la "
      + "pantalla misma, por ejemplo una lista que no cargó, aparece en la pantalla de atrás. Al cerrar el "
      + "formulario se descarta su mensaje, porque ese intento terminó. Lo que informó la pantalla misma se "
      + "queda.",
    gettingAroundSearchablePicker:
      "Los campos de nombre de parvada y de cliente son <strong>selectores de búsqueda</strong>: escriba para "
      + "buscar, use las flechas del teclado o el puntero para explorar los resultados, y presione "
      + "<strong>Entrar</strong> o haga clic en un resultado para elegirlo. Escribir solo explora: su elección "
      + "anterior sigue vigente hasta que elija una nueva o presione <strong>Escape</strong> para cancelar. "
      + "Una lista larga muestra <strong>Cargar más</strong>; una búsqueda o Cargar más que falle muestra "
      + "<strong>Reintentar</strong>. Si un nombre recordado o enlazado ya no se puede encontrar, el campo "
      + "muestra <strong>No disponible</strong> con Reintentar.",

    dashboardHeading: "Panel",
    dashboardTiles:
      "<strong>Recolección de la mañana</strong> muestra el progreso y una fila por lote activo, primero "
      + "los que indican <strong>Sin registro</strong>. Use <strong>Registrar</strong> para un registro "
      + "pendiente o <strong>Continuar</strong> para un borrador. La lista se pagina dentro del panel, seis "
      + "naves por página en el teléfono y ocho en una pantalla más ancha, así que se llega a todas sin "
      + "salir del Panel. La barra de progreso y el recuento de naves encima abarcan todas, no solo la "
      + "página mostrada. El resumen de la mañana combina las naves pendientes con el total de hoy, "
      + "incluidos los borradores.",
    dashboardTrend:
      "<strong>Tasa de postura</strong> traza los huevos por día del informe de producción, con el "
      + "<strong>% de postura</strong> del período elegido y su variación frente al período anterior de la "
      + "misma duración. Señale una barra, o entre al gráfico con el tabulador y use las flechas, para "
      + "leerla por separado. Un día que la granja envió sin huevos conserva una marca en la base. Un día "
      + "que nadie envió queda vacío y se lee como <strong>Sin registro</strong>. Un día que solo enviaron "
      + "algunos lotes se dibuja rayado, porque su total es lo mínimo que produjo la granja y no lo que "
      + "produjo. <strong>Máximo</strong> y <strong>Prom.</strong> salen solo de los días que registraron "
      + "todos los lotes. Cuando ningún día del período está completo, el Máximo se ajusta al día parcial "
      + "más alto y dice \"solo días incompletos\". El % de postura divide entre los días-gallina de los "
      + "lotes que registraron, así que un lote que olvida reduce sobre cuánto se mide la cifra, nunca la "
      + "cifra misma. <strong>Período</strong> elige la ventana. Elija los últimos 7 o 14 días completos, o "
      + "<strong>Período personalizado…</strong> con <strong>Desde</strong>, <strong>Hasta</strong> y "
      + "<strong>Aplicar</strong> hasta 14 días. Esta tarjeta siempre dibuja una barra por día, así que "
      + "rechaza un período más largo en el formulario en vez de redibujarlo a otra escala, y recuerda su "
      + "elección en este dispositivo. La ventana siempre termina ayer o antes y cuenta <strong>solo días "
      + "enviados</strong>. Un día aún en borrador se lee como Sin registro hasta que se envía, a "
      + "diferencia de Informes, donde el rango puede llegar a hoy. Elija <strong>Todos los lotes</strong> "
      + "o un solo lote encima del gráfico para acotar toda la tarjeta a ese lote, incluidas las barras, la "
      + "integridad, Prom. y ambos períodos de postura. Con un solo lote accesible su nombre aparece sin "
      + "selector. <strong>Ampliar</strong> abre el mismo gráfico a pantalla completa, donde "
      + "<strong>Período</strong> ofrece los últimos 30 días completos o un <strong>Período "
      + "personalizado…</strong> de hasta 365. Sobre las barras hay un mapa de todo el período con un "
      + "recuadro que marca los días en pantalla: desplace o deslice las barras para moverlo, o pulse el "
      + "mapa para saltar allí. Un período que cabe en pantalla ocupa todo el gráfico; uno más largo se "
      + "desplaza, con el día más reciente en el borde derecho. <strong>Volver al panel</strong> o Escape "
      + "lo cierra, y el período de la tarjeta no cambia.",
    dashboardOrders: "<strong>Pedidos recientes</strong> muestra el cliente, importe y estado, con la cantidad de la primera línea y el nombre actual de su grado, cinco pedidos por página. Avanzar de página pide los cinco siguientes, así que el total aparece al llegar la última. +N indica líneas adicionales. Renombrar un grado también cambia su nombre en pedidos antiguos; si no está disponible, solo se muestra la cantidad.",
    dashboardStock: "<strong>Existencias disponibles</strong> muestra el total y una <strong>barra apilada</strong> de su composición por grado, seguida de una tabla de <strong>Grado</strong>, <strong>Cantidad</strong> y <strong>Proporción</strong>. Pase el puntero o enfoque una fila para resaltarla. Los huevos restringidos se indican aparte. Las cantidades coinciden con Existencias.",

    signingInHeading: "Iniciar sesión",
    signingInBasic:
      "Inicie sesión con su <strong>código de granja</strong> y, a continuación, con el correo "
      + "electrónico y la contraseña que configuró su administrador. Una contraseña incorrecta simplemente "
      + "indica <strong>Correo electrónico o contraseña inválidos</strong> — inténtelo de nuevo.",
    signingInRateLimit:
      "Cluckwork <strong>limita</strong> los intentos de inicio de sesión desde el mismo lugar, para "
      + "frenar los intentos de adivinar contraseñas. Después de demasiados intentos en pocos minutos verá "
      + "<strong>\"Demasiados intentos de inicio de sesión\"</strong>. No es una falla. Espere unos minutos "
      + "e inténtelo de nuevo. Estar <em>ya conectado</em> nunca se ve afectado.",
    signingInAccountLock:
      "Por separado, demasiadas contraseñas incorrectas para <em>una cuenta</em> bloquean brevemente "
      + "<em>esa</em> cuenta. Mientras está bloqueada, incluso la contraseña correcta sigue indicando "
      + "<strong>Correo electrónico o contraseña inválidos</strong>. Espere hasta unos 15 minutos e "
      + "inténtelo de nuevo.",
    signingInSecondFactor:
      "<strong>Autenticación en dos pasos.</strong> Cuando está activada en su cuenta, una contraseña correcta "
      + "es solo el primer paso. Cluckwork pide entonces el <strong>código de autenticación</strong> de 6 dígitos "
      + "de la aplicación de su teléfono. Sin su teléfono, ingrese uno de sus <strong>códigos de recuperación</strong>; "
      + "cada uno funciona una vez. Ingrese el código en unos 5 minutos: después, al enviarlo, vuelve al inicio de sesión. Los "
      + "códigos incorrectos cuentan para el mismo bloqueo breve de la cuenta que las contraseñas incorrectas.",
    // #1285 — inicio de sesión con llave de acceso, autocompletado y la llave en el segundo paso.
    signingInPasskey:
      "<strong>Llaves de acceso.</strong> Elija <strong>Iniciar sesión con una llave de acceso</strong>, o elija una "
      + "llave de acceso que su navegador ofrezca en el campo Correo electrónico. Puede dejar el código de granja en blanco: la "
      + "llave de acceso dice a qué granja pertenece, y este dispositivo recuerda esa granja. Si hay un código de "
      + "granja en el campo, la llave de acceso debe ser de esa granja. Si tiene una llave de acceso, una contraseña "
      + "correcta es solo el primer paso: termine con <strong>Usar una llave de acceso</strong>, o con un código de "
      + "autenticación si también tiene la aplicación. Si llegan muchas solicitudes de llave de acceso desde su red "
      + "en poco tiempo, el botón de llave de acceso se desactiva unos minutos; su contraseña sigue funcionando. "
      + "Donde las llaves de acceso están desactivadas en esta dirección web, la página de inicio de sesión no ofrece ninguna. "
      + "Cuando las llaves de acceso están activadas y su navegador puede crear una, un usuario sin llave de acceso "
      + "ve una sugerencia única en este navegador tras iniciar sesión con contraseña (después de cualquier cambio "
      + "de contraseña obligatorio, salvo los propietarios que ya ven el aviso del requisito para propietarios) con "
      + "<strong>Crear llave de acceso</strong> y <strong>Ahora no</strong>.",
    signingInPersistence:
      "Su inicio de sesión se guarda de forma segura en su navegador y permanece activo mientras trabaja, "
      + "incluso al recargar y con la aplicación abierta en <strong>varias pestañas</strong> a la vez. "
      + "Después de que la aplicación se <strong>actualiza</strong> es posible que se le pida iniciar "
      + "sesión una vez más — eso es normal.",
    // machine-drafted (#532) — pending native review.
    signingInMultiTabResync:
      "Cada granja mantiene su propia sesión segura en este navegador, por lo que las granjas abiertas en "
      + "distintas <strong>pestañas</strong> ya no se reemplazan entre sí. Una pestaña recuerda su granja "
      + "al recargar. Una pestaña sin una granja recordada que encuentre varias sesiones vuelve al inicio "
      + "de sesión en lugar de adivinar. Elija el código de granja e inicie sesión. La página de inicio de "
      + "sesión también recuerda los códigos de granja con los que ha iniciado sesión en este dispositivo y "
      + "los ofrece como un selector, y un enlace ?farm= rellena previamente el campo. Cada granja "
      + "recordada puede eliminarse de esa lista con su control Olvidar. Al hacerlo no se borra la sesión "
      + "de ninguna otra granja ni ninguna otra preferencia del dispositivo.",
    // machine-drafted (#283) — pending native review.
    signingInFirstRun:
      "<strong>Primer inicio de sesión en una granja nueva.</strong> No hay una contraseña "
      + "predeterminada. Un operador ejecuta un comando de configuración único que imprime una contraseña "
      + "temporal y el código de la granja. Inicie sesión con ambos y llegará a una pantalla de "
      + "<strong>Establecer su contraseña</strong> en lugar de la aplicación normal. Nada más funciona "
      + "hasta que elija su propia contraseña allí. Esto es distinto de un <em>Cambio de contraseña</em> "
      + "ordinario. Hasta que se realice ese paso de configuración, al intentar iniciar sesión se le indica "
      + "esto y se le remite a quien administra el servidor, en lugar de afirmar que sus datos eran "
      + "incorrectos.",
    // #308/#356/#360 (machine-drafted, pending native review)
    signingInStepUp:
      "Algunas acciones en la pantalla <strong>Usuarios</strong> le piden confirmar que es usted "
      + "directamente en el diálogo: crear cualquier usuario, restablecer la contraseña de cualquier "
      + "usuario, cambiar el rol de cualquier usuario, cambiar un correo de inicio de sesión, deshabilitar un usuario, "
      + "volver a habilitar un usuario, restablecer la autenticación en dos pasos de un usuario, quitar las llaves de acceso de un usuario, asignar un "
      + "trabajador a un lote, y quitarle a un trabajador la asignación "
      + "de un lote. Esto confirma que realmente es usted antes de otorgar acceso o retirárselo "
      + "a otra persona. Los cambios de nombre para mostrar no vuelven a pedirla. "
      + "Si tiene una llave de acceso y las llaves de acceso pueden usarse en esta dirección web, el diálogo muestra \"Use su llave de acceso para confirmar esta acción.\" sobre el botón de la acción (y ofrece <strong>Usar contraseña y código de autenticación</strong> si también tiene una aplicación de autenticación). "
      + "Cuando la autenticación en dos pasos está activada sin llave de acceso, estas acciones, <strong>Permitir</strong> "
      + "para una aplicación conectada y <strong>Cambiar contraseña</strong> piden su contraseña y un <strong>Código de "
      + "autenticación o código de recuperación</strong>. Cada código funciona una vez, así que para una segunda "
      + "acción justo después, espere el siguiente código. "
      + "Sin ninguno de los dos factores, piden solo su contraseña actual; donde no puede usarse una llave de acceso, un usuario que solo tiene llaves de acceso ve un aviso y el botón de acción queda deshabilitado. "
      + "En <strong>Cuenta</strong> › <strong>Seguridad</strong>, <strong>Configurar</strong>, "
      + "<strong>Reemplazar aplicación de autenticación</strong>, <strong>Regenerar</strong>, "
      + "<strong>Desactivar</strong>, <strong>Añadir llave de acceso</strong> y "
      + "<strong>Quitar</strong> en una llave de acceso usan la misma confirmación.",
    signingInAppAddress:
      "<strong>Conectar una aplicación de IA.</strong> Para conectar una aplicación de IA compatible, "
      + "agregue Cluckwork en la aplicación con esta dirección: <code>{{address}}</code>. La aplicación abre "
      + "Cluckwork en su navegador; inicie sesión si se lo pide. Revise lo que pide, escriba <strong>Su "
      + "contraseña actual</strong> y elija <strong>Permitir</strong>. Cluckwork no le da ningún ID de "
      + "cliente ni secreto que copiar, porque las aplicaciones compatibles configuran su propio inicio de "
      + "sesión. Una aplicación que exige un secreto de cliente no puede conectarse.",
    signingInAppClaude:
      "<strong>Claude</strong> (claude.ai y la aplicación de escritorio de Claude). Vaya a "
      + "<strong>Customize › Connectors</strong>, elija <strong>Add custom connector</strong>, pegue la "
      + "dirección y elija <strong>Add</strong>. En un plan Team o Enterprise, un Owner de la organización de "
      + "Claude lo agrega en <strong>Organization settings › Connectors</strong>, y usted elige "
      + "<strong>Connect</strong> en él dentro de <strong>Customize › Connectors</strong>. El plan Free "
      + "permite un conector personalizado. Claude se conecta desde los servidores de Anthropic, así que esta "
      + "dirección debe ser accesible desde internet.",
    signingInAppClaudeCode:
      "<strong>Claude Code.</strong> Ejecute <code>claude mcp add --transport http cluckwork "
      + "{{address}}</code>, luego ejecute <code>claude mcp login cluckwork</code>, o escriba "
      + "<code>/mcp</code> en Claude Code, e inicie sesión en el navegador que se abre. Claude Code se "
      + "ejecuta en su computadora, así que basta con que la dirección sea accesible desde ella.",
    signingInConnectApp:
      "<strong>Conectar una aplicación.</strong> Una aplicación externa, como un asistente de IA, puede "
      + "pedir actuar como usted. Cluckwork muestra lo que pide, entre <strong>Leer datos de la "
      + "granja</strong>, <strong>Anotar registros diarios</strong>, <strong>Enviar registros "
      + "diarios</strong>, <strong>Anotar operaciones de la granja</strong> y <strong>Anotar gastos</strong>, "
      + "cada uno con una casilla. Desmarque los que no quiera permitir, incluido <strong>Leer datos de la "
      + "granja</strong>, y elija <strong>Permitir</strong> después de escribir <strong>Su contraseña "
      + "actual</strong>. Sin nada marcado, solo queda <strong>Cancelar</strong>. Nunca puede hacer más que "
      + "su propio rol: un permiso que su rol no puede usar aparece como <strong>Su rol no lo "
      + "permite</strong> y no tiene casilla. Cuando una aplicación se conecta otra vez, lo que permitió "
      + "antes aparece marcado y el resto como <strong>Nuevo</strong>, y siempre se pide su contraseña. "
      + "Desmarcar un permiso no lo quita de una conexión anterior: para quitarlo, elija "
      + "<strong>Desconectar</strong> en <strong>Cuenta</strong> › <strong>Aplicaciones conectadas</strong> y "
      + "vuelva a conectar la aplicación. La aplicación eligió su propio nombre, así que permítala solo si "
      + "acaba de empezar a conectarla. <strong>Detalles</strong> tiene la explicación completa.",
    // #799 — control names match the connectedApps and nav catalogs (#688).
    signingInConnectedApps:
      "<strong>Aplicaciones conectadas.</strong> <strong>Cuenta</strong> muestra cada aplicación que "
      + "permitió actuar como usted, con lo que puede hacer, cuándo se conectó y su último uso. "
      + "<strong>Desconectar</strong> la detiene en su próxima solicitud, en todas las conexiones que le "
      + "aprobó; para volver a usarla, conéctela de nuevo con su contraseña. Lo que puede hacer reúne todas "
      + "esas conexiones, así que conectarla otra vez con menos permisos no lo reduce. Se marca la aplicación "
      + "que no se usa en 30 días. El propietario ve todas las aplicaciones de la granja en "
      + "<strong>Configuración</strong> › <strong>Aplicaciones conectadas</strong>, puede filtrar por "
      + "<strong>Persona</strong> y puede desconectar cualquiera, lo que hace menos que desactivar a la "
      + "persona. Desactivar <strong>Permitir aplicaciones conectadas</strong>, arriba en esa página, detiene "
      + "todas las aplicaciones y toda conexión nueva hasta que el propietario lo vuelva a activar; no se "
      + "desconecta nada.",
    signingInAppTools:
      "<strong>Qué puede hacer una aplicación de IA conectada.</strong> Puede hacer solo lo que permiten a "
      + "la vez su rol y sus permisos. Con <strong>Leer datos de la granja</strong>, todos los roles pueden "
      + "leer lotes, existencias, lotes de huevos y sus movimientos, y entradas diarias "
      + "(<code>cluckwork_list_flocks</code>, <code>cluckwork_read_stock</code>, "
      + "<code>cluckwork_list_egg_lots</code>, <code>cluckwork_list_egg_lot_movements</code>, "
      + "<code>cluckwork_list_daily_entries</code>). Todos los roles menos <strong>Solo lectura</strong> "
      + "pueden leer clientes y pedidos de venta (<code>cluckwork_list_customers</code>, "
      + "<code>cluckwork_list_sales_orders</code>). Solo <strong>Administrador</strong>, "
      + "<strong>Gerente</strong> y <strong>Ventas</strong> ven lo que se debe y se pagó "
      + "(<code>cluckwork_list_order_payments</code>, <code>cluckwork_list_customer_balances</code>). Con "
      + "<strong>Anotar registros diarios</strong>, <strong>Administrador</strong>, <strong>Gerente</strong> "
      + "y <strong>Trabajador</strong> pueden anotar el día de un lote "
      + "(<code>cluckwork_record_daily_entry</code>). Con <strong>Enviar registros diarios</strong>, los "
      + "mismos roles pueden enviar un borrador, lo que pasa sus huevos a existencias "
      + "(<code>cluckwork_submit_daily_entry</code>). Con <strong>Anotar operaciones de la granja</strong>, "
      + "pueden anotar uso de alimento, uso de agua y compras de inventario "
      + "(<code>cluckwork_record_feed_usage</code>, <code>cluckwork_record_water_usage</code>, "
      + "<code>cluckwork_record_inventory_purchase</code>). Con <strong>Anotar gastos</strong>, solo "
      + "<strong>Administrador</strong> y <strong>Gerente</strong> pueden anotar un gasto "
      + "(<code>cluckwork_record_expense</code>). Un trabajador con lotes asignados solo recibe esos lotes.",
    signingInAppLimits:
      "<strong>Qué anota y qué ve una aplicación de IA.</strong> Una entrada hecha por una aplicación "
      + "empieza como <strong>Borrador</strong>. Sus huevos entran en existencias cuando una persona la abre "
      + "en <strong>Registro diario</strong> y pulsa <strong>Enviar día</strong>, o cuando la envía una "
      + "aplicación con permiso para <strong>Enviar registros diarios</strong>. Anotar otra vez el mismo lote "
      + "y día cambia el borrador. El uso de alimento y de agua, las compras y los gastos no tienen borrador: "
      + "cuentan al instante, igual que en la aplicación. La aplicación recibe dónde se corrige cada uno. Un "
      + "<strong>Administrador</strong> o <strong>Gerente</strong> usa <strong>Corregir existencias</strong> "
      + "en <strong>Inventario</strong> para el alimento y las compras, <strong>corregir</strong> en "
      + "<strong>Agua</strong> o <strong>Gastos</strong>, y <strong>ajustar</strong> o "
      + "<strong>anular</strong> en <strong>Historial</strong> para una entrada enviada. Cada anotación lleva "
      + "una clave de idempotencia, una etiqueta que elige la aplicación, así que reenviarla en las 48 horas "
      + "tras su éxito no guarda nada dos veces. Un reenvío posterior se ejecuta de nuevo, así que revise "
      + "antes el registro. La aplicación lee como máximo 100 filas a la vez. Nunca ve notas de texto libre, "
      + "descripciones, referencias de pago, motivos escritos ni datos de contacto, porque cualquiera podría "
      + "escribir ahí instrucciones para una IA. Las notas y descripciones que envía se guardan, pero nunca "
      + "se le muestran.",
    signingInAppRefused:
      "<strong>Cuando se rechaza una aplicación de IA.</strong> Mientras <strong>Permitir aplicaciones "
      + "conectadas</strong> está desactivado, las aplicaciones reciben <strong>Las aplicaciones conectadas "
      + "están desactivadas</strong> y vuelven a funcionar cuando se activa. Después de "
      + "<strong>Desconectar</strong>, de cambiar o restablecer su contraseña, o de un cambio de su correo o "
      + "su rol, la aplicación sale de <strong>Aplicaciones conectadas</strong> y debe conectarse de nuevo "
      + "con su contraseña. Una herramienta que su rol no permite queda oculta. Para un permiso que no dio, "
      + "como <strong>Enviar registros diarios</strong>, conéctela de nuevo y márquelo; aparece marcado como "
      + "<strong>Nuevo</strong>. Claude Code pide todos los permisos que ofrece Cluckwork al conectarse de "
      + "nuevo, así que no hay que cambiar su configuración.",
    signingInCredentialEpoch:
      "Cuando un administrador restablece una contraseña, su sesión actual puede invalidarse inmediatamente. Si "
      + "ve un mensaje indicando que sus credenciales cambiaron, inicie sesión de nuevo con su contraseña actual.",
    interfaceLanguage:
      "<strong>Idioma de la interfaz.</strong> Cualquiera puede elegir el idioma en que se muestra la "
      + "interfaz desde <strong>Cuenta → Preferencias</strong>. Las opciones son inglés, español y tagalo. "
      + "La traducción es un trabajo en progreso. Ya están traducidas las pantallas de inicio de sesión y "
      + "ventas, los mensajes de error, y la propia <strong>Cuenta → Preferencias</strong>. El resto de la "
      + "pantalla de Cuenta, incluida la sección de contraseña, y el resto de la aplicación se están "
      + "traduciendo pantalla por pantalla. Hasta que una pantalla esté traducida, se muestra en inglés, "
      + "sea cual sea el idioma que eligió.",

    dailyLoopHeading: "El ciclo diario",
    dailyLoopChain:
      "Todo en Cluckwork depende de una sola cadena: usted registra una <strong>entrada diaria</strong> por "
      + "cada lote (huevos por grado, pérdidas, muertes), la <strong>envía</strong>, y al enviarla se crean "
      + "<strong>lotes de huevos</strong> fechados — esas son sus <strong>existencias</strong> vendibles. Un "
      + "<strong>pedido de venta</strong> toma de las existencias al confirmarlo, siempre los huevos más "
      + "antiguos primero. El alimento fluye de la misma manera del lado de entrada: las compras ingresan "
      + "alimento a las existencias, el uso diario las reduce por lote.",
    dailyLoopSummary: "Registrar entrada → enviar → lotes de huevos → existencias → pedido → confirmar.",

    rolesHeading: "Quién puede hacer qué",
    rolesWorkers:
      "Cinco tipos de inicio de sesión. Los <strong>Trabajadores</strong> llevan a cabo el ciclo diario — "
      + "registran y envían entradas, reciben alimento, registran el uso de alimento y agua, crean "
      + "clientes, gestionan pedidos desde borrador hasta confirmación. Un trabajador puede restringirse a "
      + "<strong>lotes asignados</strong>: sin asignaciones puede registrar para cualquier lote; la primera "
      + "asignación lo restringe a los indicados. Los trabajadores no pueden crear lotes — eso es "
      + "administración de Propietario/Gerente.",
    rolesManagers:
      "Los <strong>Gerentes</strong> hacen todo lo que hacen los trabajadores, además del trabajo operativo "
      + "que <strong>deshace o corrige</strong>: anulaciones, correcciones de existencias y agua, "
      + "creación de lotes y cambios de ciclo de vida de los lotes, sacrificios, los catálogos de "
      + "grados/productos/artículos, gastos, "
      + "informes de dinero, el registro de auditoría y las exportaciones.",
    rolesSalesReadOnly:
      "Los inicios de sesión de <strong>Ventas</strong> gestionan clientes, pedidos y <strong>pagos</strong> "
      + "— pero no captura de producción ni gastos. Los inicios de sesión de <strong>Solo lectura</strong> "
      + "ven existencias, historial e informes, y no pueden cambiar nada.",
    rolesAdmin:
      "<strong>Administrador (propietario)</strong> hace todo lo que hace un gerente y es el único rol que "
      + "administra la Configuración de la granja, la identidad visual y los usuarios: crea inicios de "
      + "sesión en la pantalla <strong>Usuarios</strong> (correo "
      + "electrónico, contraseña, un nombre opcional y rol) y asigna trabajadores a lotes. El nombre de un "
      + "usuario se puede cambiar más tarde desde la acción <strong>editar</strong> de la fila, y la acción "
      + "<strong>contraseña</strong> establece una contraseña olvidada sin necesitar la anterior. La acción "
      + "<strong>rol</strong> asciende o desciende a un usuario existente entre los cinco roles — rechaza "
      + "dirigirse a su propio inicio de sesión, y rechaza degradar al último Administrador (propietario) "
      + "de la cuenta, para que la granja nunca pueda quedarse sin administración de usuarios. Las acciones "
      + "protegidas sobre usuarios piden al Administrador (propietario) confirmar su identidad: con una llave "
      + "de acceso cuando tiene una y las llaves de acceso están activadas en esta dirección web, con contraseña "
      + "y código cuando la autenticación en dos pasos está activada, o solo con la contraseña actual cuando no "
      + "tiene ninguna configurada. "
      + "Un cambio de rol cierra la sesión afectada en todas partes en su siguiente solicitud, igual que un "
      + "restablecimiento de contraseña. Los controles que no puede usar "
      + "están ocultos, y el servidor los rechaza de todos modos. "
      + "Seleccione la fila de otro usuario para encontrar <strong>contraseña</strong>, <strong>cambiar "
      + "correo</strong>, <strong>lotes</strong>, <strong>restablecer dos pasos</strong>, <strong>quitar llaves de acceso</strong> y <strong>deshabilitar</strong> o <strong>habilitar</strong> "
      + "en el panel debajo de la tabla.",
    // #356 (machine-drafted, pending native review)
    rolesDisableUser:
      "<strong>Deshabilitar un inicio de sesión</strong> (pantalla Usuarios, solo Admin/propietario) corta el "
      + "acceso de inmediato — cada una de las sesiones abiertas de esa persona termina en su siguiente "
      + "solicitud, igual que un cambio de rol o un restablecimiento de contraseña. El motivo es opcional y, "
      + "de cualquier forma, queda en el registro de auditoría. <strong>Volver a habilitar</strong> restaura "
      + "su capacidad de iniciar sesión, pero nunca revive las sesiones que terminó la deshabilitación — "
      + "inician sesión de nuevo con su contraseña actual. No puede deshabilitar su propio inicio de sesión, "
      + "ni puede deshabilitar al último Administrador (propietario) de la cuenta.",
    rolesResetTwoFactor:
      "<strong>Restablecer la autenticación en dos pasos</strong> (pantalla Usuarios, solo Admin/propietario) "
      + "se ofrece para un usuario que la tiene activada, para que alguien que perdió su aplicación de "
      + "autenticación o sus códigos de recuperación pueda volver a entrar. <strong>restablecer dos pasos</strong> "
      + "hace que su aplicación de autenticación y sus códigos de recuperación dejen de funcionar y cierra su "
      + "sesión en todos los dispositivos y aplicaciones conectadas. Esa persona vuelve a iniciar sesión solo "
      + "con su contraseña y luego puede volver a configurar la autenticación en dos pasos. Un propietario no puede "
      + "restablecer la suya propia.",
    rolesRemovePasskeys:
      "<strong>Quitar las llaves de acceso de un usuario</strong> (pantalla Usuarios, solo Admin/propietario) se "
      + "ofrece para un usuario que tiene alguna. <strong>quitar llaves de acceso</strong> quita todas las llaves de "
      + "acceso que añadió y cierra su sesión en todos los dispositivos y aplicaciones conectadas. Su aplicación de "
      + "autenticación y sus códigos de recuperación se mantienen; restablecer la autenticación en dos pasos es una "
      + "acción aparte. No puede quitar aquí las suyas; use Cuenta › Seguridad.",
    rolesChangeEmail:
      "Los propietarios pueden reemplazar de inmediato el <strong>correo de inicio de sesión</strong> de un "
      + "usuario desde la pantalla Usuarios. La nueva dirección se usa en el siguiente inicio de sesión, todas "
      + "las sesiones abiertas terminan y no se envía ningún correo de confirmación. Para cambiar su propia "
      + "dirección debe haber otro propietario activo.",
    ownPassword:
      "<strong>Su propia contraseña.</strong> Cualquiera, en cualquier rol, puede cambiar su propia "
      + "contraseña en la pantalla <strong>Cuenta</strong> ingresando la actual y una nueva (al menos 12 "
      + "caracteres). Si tiene una llave de acceso y las llaves de acceso pueden usarse en esta dirección web, "
      + "<strong>Cambiar contraseña</strong> confirma con su llave de acceso al enviar; si también tiene una "
      + "aplicación de autenticación, puede cambiar con <strong>Usar un código de autenticación</strong> (y "
      + "volver con <strong>Usar una llave de acceso</strong>). Si solo tiene aplicación de autenticación, el "
      + "formulario pide un código; si solo tiene llaves de acceso donde no pueden usarse, un aviso explica por "
      + "qué y <strong>Cambiar contraseña</strong> queda deshabilitado. Cambiar su propia contraseña mantiene "
      + "este dispositivo conectado con credenciales nuevas y termina cada <em>otra</em> sesión abierta en su "
      + "siguiente solicitud. Si un administrador le establece la contraseña, todas sus sesiones abiertas "
      + "terminan en su siguiente solicitud.",

    dialogsHeading: "Agregar y corregir",
    dialogsPopup:
      "Agregar y corregir ocurren en una ventana emergente. Busque el botón <strong>Nuevo …</strong> junto "
      + "al título de la pantalla — nuevo grado, producto, cliente, lote, artículo, usuario, pedido. El "
      + "enlace <strong>editar</strong> o <strong>corregir</strong> de cada fila abre la misma ventana "
      + "emergente con los valores de esa fila ya completados.",
    dialogsDrillDowns:
      "Las vistas detalladas funcionan de la misma manera. Abra el libro mayor de <strong>aves</strong> de "
      + "un lote para registrar un sacrificio, un artículo de inventario para registrar una compra, uso de "
      + "alimento o una corrección de existencias, un pedido para <strong>registrar un pago</strong>, o los "
      + "<strong>lotes</strong> de un trabajador para gestionar su acceso — el libro mayor permanece donde "
      + "está y el formulario viene a usted.",
    dialogsCancel:
      "<strong>Cancelar</strong>, Escape, o un clic fuera cierra la ventana emergente, no registra nada y "
      + "borra lo que escribió — al volver a abrirla empieza con un formulario en blanco. Si un guardado "
      + "falla, la ventana permanece abierta con sus valores y el motivo, para que pueda corregirlo e "
      + "intentarlo de nuevo — reintentar es seguro, nunca registra lo mismo dos veces.",
    dialogsModal:
      "Mientras una ventana emergente está abierta, la página detrás <strong>espera</strong>: los clics, la "
      + "tecla Tab y el lector de pantalla permanecen dentro del formulario, así nada de atrás se cambia por "
      + "accidente, y Escape cierra la ventana en la que está trabajando.",
    dialogsInlineForms:
      "Las pantallas cuyo único trabajo es la captura mantienen su formulario en la página: <strong>Entrada "
      + "diaria</strong>, <strong>Agua</strong>, registrar un gasto, y agregar líneas a un pedido en "
      + "borrador. Las que usa todos los días — sin clic adicional.",
    dialogsSteppers:
      "Los conteos de números enteros — conteos de huevos, conteos de aves, cantidades de venta, huevos por "
      + "unidad — tienen botones <strong>−</strong> y <strong>+</strong> del tamaño del pulgar: toque para "
      + "uno, <strong>mantenga presionado</strong> para acelerar. La cantidad de una línea de venta nunca "
      + "baja de 1 y siempre es un <strong>número entero</strong>, ya sea con los botones o escrita. Los "
      + "decimales van en los precios, que se escriben.",
    dialogsConfirm:
      "<strong>Las acciones que no se pueden deshacer preguntan primero.</strong> Enviar un día, confirmar "
      + "o cancelar un pedido, agotar o archivar un lote — cada una indica lo que está por suceder y "
      + "espera. El teclado comienza en <strong>Cancelar</strong>, para que presionar Enter por costumbre "
      + "nunca lo confirme. Un botón <strong>rojo</strong> significa que la acción deshace o retira algo: "
      + "anular, cancelar un borrador, agotar, archivar. Enviar un día y confirmar un pedido tampoco se "
      + "pueden deshacer, pero son la forma normal de avanzar en la semana.",
    dialogsVoidReason:
      "<strong>Las anulaciones necesitan un motivo.</strong> Anular una entrada diaria, un pago o un "
      + "pedido confirmado pregunta de la misma manera pero primero solicita un motivo por escrito — se "
      + "guarda con la anulación y se muestra dondequiera que ese registro aparezca después, así que "
      + "escriba lo que realmente sucedió. Déjelo vacío y la ventana emergente lo indica en el momento, "
      + "conservando lo que haya escrito.",

    dailyEntryHeading: "Entrada diaria",
    dailyEntryDefaultFlock:
      "La pantalla se abre en el lote sobre el que registró por última vez — Entrada diaria y Agua "
      + "comparten esa memoria, por granja, en este dispositivo. Si no hay nada recordado, se abre en el "
      + "primer lote activo; uno agotado se selecciona por defecto solo cuando la granja no tiene ningún "
      + "lote activo — el selector los ofrece igualmente.",
    dailyEntryPanes:
      "Elija el lote y la fecha en la parte superior, luego trabaje en dos paneles uno al lado del otro: "
      + "<strong>1 Conteo de huevos</strong> (total, rotos, sucios, descartados, muertes) y <strong>2 "
      + "Clasificación</strong>. Los conteos producen una cifra <strong>vendible</strong>, y ese es el "
      + "número al que deben sumar los grados. Un borrador puede quedar parcialmente clasificado, o sin "
      + "clasificar — para enviar, debe cuadrar exactamente.",
    dailyEntryGradingDown:
      "La clasificación cuenta <strong>hacia abajo</strong>. Junto a los grados se muestra cuántos huevos "
      + "vendibles le quedan por ubicar. Se pone verde en cuanto el día cuadra, y rojo si se excede. "
      + "Excederse bloquea guardar el borrador además de Enviar. Enviar se bloquea siempre que ese número "
      + "esté por encima o por debajo de cero. Un borrador puede quedar clasificado a medias, o sin "
      + "clasificar.",
    dailyEntryButtons:
      "Cada conteo tiene botones <strong>−</strong> y <strong>+</strong>. Toque para uno, o "
      + "<strong>mantenga presionado</strong>. Se acelera a medida que avanza, así que unos cientos de "
      + "huevos toman aproximadamente un segundo. El <strong>+</strong> de un grado no se detiene en el "
      + "total actual del día. Cuente los grados primero y el total se ajusta para igualarlos. Solo aumenta "
      + "el total, nunca lo reduce, así que recortar el total en el paso 1 nunca empuja un grado hacia "
      + "abajo. Las granjas que cuentan por bandeja pueden hacer que cada toque cuente una unidad de "
      + "empaque completa en lugar de un huevo. El valor predeterminado de la granja está en "
      + "<strong>Configuración</strong>, y cada persona puede elegir el suyo en su pantalla de "
      + "<strong>Cuenta</strong>. Cuando una unidad de empaque está en uso, los propios botones lo indican "
      + "(<strong>−30 / +30</strong>), y una nota sobre los paneles nombra la unidad. Escribir sigue "
      + "ingresando números exactos.",
    dailyEntryPutAllIn:
      "La mayoría de los días terminan de la misma manera — un grado se lleva lo que queda. <strong>Poner "
      + "todo en…</strong> junto al conteo restante lo hace en un solo movimiento: arrástrelo a un grado, o "
      + "tóquelo y elija uno.",
    dailyEntrySaveBar:
      "Ambos botones de guardar permanecen en una barra en la parte inferior de la pantalla mientras se "
      + "desplaza. En un teléfono esa barra también muestra el conteo vendible y cuántos quedan, para que "
      + "nunca pierda de vista si el día cuadra.",
    dailyEntrySaveSubmit:
      "<strong>Guardar borrador</strong> mantiene el día editable. <strong>Enviar</strong> lo hace oficial: "
      + "crea los lotes de huevos del día y registra las muertes en el libro mayor de aves del lote. Los "
      + "trabajadores ya no pueden editarlo — un administrador puede ajustarlo o anularlo (vea \"Corregir "
      + "errores\").",
    dailyEntryLocking:
      "Las entradas enviadas se <strong>bloquean automáticamente después de 7 días</strong>. Bloqueada "
      + "solo significa que la ventana de corrección para arreglos rutinarios ha pasado — el "
      + "ajuste/anulación por parte de un administrador aún funciona en entradas bloqueadas.",
    dailyEntryToday:
      "\"Hoy\" significa <strong>el hoy de su granja</strong>, no el reloj de alguna otra parte del mundo. "
      + "Puede registrar cualquier día hasta e incluyendo ese; un día que aún no ha ocurrido en la granja "
      + "se rechaza — aquí y en todos los demás lugares donde ingresa una fecha: uso de alimento y agua, "
      + "compras de alimento y correcciones de existencias, gastos, pedidos, pagos, y la fecha de colocación de un "
      + "lote. La misma fecha decide cuándo los huevos salen de un período de retiro, qué huevos puede "
      + "tomar una venta, el día en que un lote se agota o archiva, y el rango en que se abren los informes "
      + "— para que nada discrepe sobre qué día es.",
    dailyEntryOnePerDay:
      "Una entrada por lote por día. Reabrir un día que tiene un borrador lo carga para edición y muestra "
      + "una insignia de <strong>Editando borrador</strong> junto al título, para que retomar el trabajo "
      + "guardado nunca parezca empezar de cero. Si el precargado falla, guardar se bloquea hasta que tenga "
      + "éxito, para que un borrador existente nunca se sobrescriba en silencio.",
    dailyEntryDepletedBackfill:
      "Los lotes agotados aceptan entradas retroactivas hasta su fecha de agotamiento; los lotes "
      + "archivados no aceptan ninguna.",

    flocksHeading: "Lotes y aves",
    flocksCurrentBirds:
      "Las <strong>aves actuales</strong> de un lote = su conteo inicial menos todo lo registrado en su "
      + "<strong>libro mayor de aves</strong>: muertes (agregadas automáticamente al enviar entradas), "
      + "<strong>sacrificios</strong> (aves retiradas deliberadamente — vendidas, sacrificadas, regaladas), "
      + "y <strong>ajustes</strong> manuales (correcciones de conteo, en cualquier dirección).",
    flocksLifecycle:
      "Ciclo de vida: <strong>Activo</strong> (normal) → <strong>Agotado</strong> (aves ya no quedan; el "
      + "historial permanece, se permite retroactivo) → <strong>Archivado</strong> (oculto del trabajo "
      + "diario). Agotar y archivar piden confirmación; ambos son reversibles con <strong>Reactivar</strong>.",
    flocksEditing:
      "Al editar un lote (<strong>editar</strong> en la fila o en el inspector del registro) se comprueba si "
      + "hubo cambios simultáneos. Si otra persona guardó antes, el guardado se rechaza y el formulario "
      + "recarga sus valores para que vuelva a aplicar sus cambios.",
    flocksPermissions:
      "Propietario y Gerente crean lotes. Cualquiera puede ver los lotes que tiene permitido ver y sus "
      + "libros mayores de aves. Editar un lote, los cambios de ciclo de vida y registrar "
      + "sacrificios/ajustes son solo para administradores.",

    gradesHeading: "Grados de huevo",
    gradesBuckets:
      "Los grados son las categorías de clasificación de su granja — tamaños (Grande…), calidades "
      + "(Roto…), o personalizados. Solo los grados <strong>vendibles</strong> aparecen en la captura de "
      + "entradas y en los pedidos; las categorías no vendibles son de contabilidad.",
    gradesDeactivating:
      "Los grados nunca se eliminan. <strong>Desactivar</strong> elimina un grado de la captura y de los "
      + "selectores de pedidos: sus existencias siguen contándose y las líneas de pedido agregadas antes "
      + "aún pueden confirmarse, pero no se puede colocar en líneas de pedido <em>nuevas</em> — reactive el "
      + "grado para vender las existencias restantes. El historial sigue mostrando su nombre.",
    gradesLowStockFloor:
      "Un grado puede llevar un <strong>Mínimo de existencias (huevos)</strong>: el punto en el que "
      + "Existencias y el Panel empiezan a avisar de que el grado se está agotando. Déjelo en blanco para "
      + "no avisar. Solo un propietario define o borra un mínimo; los demás lo ven en la tabla y en el "
      + "inspector del registro.",
    gradesAdminOnly: "El catálogo de grados es configuración — administrarlo es solo para administradores.",

    productsHeading: "Productos (admin)",
    productsWhatYouSell:
      "Los productos son lo que vende — \"Huevos Grandes por docena\", \"Cartón mixto\". Cada producto de "
      + "huevo apunta a un grado de huevo (de ahí vienen sus existencias) y lleva una unidad de venta y un "
      + "precio predeterminado opcional. Por ahora solo existen productos de huevo.",
    productsPackedUnits:
      "Las <strong>unidades empacadas</strong> establecen cuántos huevos contiene cada unidad — su cartón "
      + "podría ser de 12, 18 o 30. Cambiar una unidad solo afecta las ventas futuras; los pedidos pasados "
      + "conservan el conteo con el que se vendieron.",

    stockHeading: "Existencias",
    stockLots:
      "Cada grado se expande en sus <strong>lotes</strong> (uno por día enviado), y cada lote en su "
      + "<strong>libro mayor de movimientos</strong> — una línea explícita por cada producción, venta, "
      + "corrección o anulación. La suma acumulada siempre es igual al saldo mostrado; nada cambia las "
      + "existencias sin dejar una línea. La lista de lotes muestra los 50 más recientes a la vez — "
      + "acótela con las fechas <strong>Desde/Hasta</strong> para llegar a un lote antiguo, o siga "
      + "cargando más.",
    stockRestricted:
      "Las existencias son la suma de sus lotes de huevos por grado. La columna <strong>restringido</strong> "
      + "está reservada para períodos de retiro por medicación — esa función llega con el seguimiento de "
      + "medicación. <strong>Nada marca huevos como restringidos todavía, así que el sistema no impone "
      + "tiempos de retiro hoy</strong> — gestione los períodos de retiro fuera de Cluckwork por ahora.",
    stockLowStockFloor:
      "Un grado cuyos huevos disponibles han bajado de su <strong>Mínimo de existencias</strong> se "
      + "señala aquí y en el Panel: una banda en la parte superior del tablero los cuenta y cada grado "
      + "lleva una etiqueta <strong>Bajo el mínimo</strong> con cuánto le falta. Los huevos restringidos "
      + "no cuentan para el mínimo, porque no se pueden vender. Los mínimos se definen por grado en Grados.",
    stockFifo: "Vender siempre toma primero los lotes más antiguos, para que las existencias roten naturalmente.",
    stockWriteOff:
      "Las existencias perdidas — roturas, deterioro, huevos consumidos en casa — se registran con "
      + "<strong>dar de baja</strong> en el lote (Propietario/Gerente, motivo obligatorio). Reduce el disponible "
      + "del lote sin tocar las cifras de producción del día; un recuento también puede devolver huevos, hasta lo "
      + "que se dio de baja previamente. Si el recuento indica que la <em>puesta</em> del día era incorrecta, "
      + "ajuste la entrada diaria en su lugar.",

    inventoryHeading: "Alimento e inventario",
    inventoryItems:
      "Los <strong>artículos</strong> definen lo que rastrea (alimento, suplementos…) y la unidad en que se "
      + "mide. La unidad se bloquea una vez que se han recibido existencias — las cantidades registradas "
      + "deben seguir significando lo que significaban. "
      + "En el teléfono cada artículo ocupa dos líneas — nombre y disponible arriba, luego categoría, "
      + "costo e <strong>Inactivo</strong> — y al tocar uno se abren sus detalles con "
      + "<strong>editar</strong>, <strong>desactivar</strong> y <strong>abrir</strong>.",
    inventoryPurchaseUsage:
      "<strong>Registrar compra</strong> asienta las existencias recibidas como un lote fechado con su "
      + "costo. La alimentación de una parvada se registra en la <strong>página de Alimento</strong> — el "
      + "panel de un artículo alimentable enlaza directamente allí con el artículo preseleccionado.",
    inventoryLedger:
      "Cada cambio queda registrado en el <strong>libro mayor de movimientos</strong> del artículo — "
      + "compras, uso, correcciones. Las filas del libro mayor nunca se editan ni se eliminan.",
    inventoryCorrections:
      "Los errores tipográficos y el deterioro se corrigen con <strong>correcciones</strong>: un "
      + "<em>Ajuste</em> (en cualquier dirección) o un <em>Descarte</em> (baja) contra un lote específico, "
      + "siempre con un motivo. La fila original y la corrección permanecen visibles.",
    inventoryPermissions:
      "Registrar compras y uso está abierto para todos; el catálogo de artículos y las correcciones de "
      + "existencias son solo para administradores.",

    feedRationPreview: "Comprobación de la ración muestra Disponible, Consumo y Después del consumo antes de registrar el alimento. El stock cambia solo cuando el registro se completa.",
    feedHeading: "Alimento",
    feedRecording:
      "<strong>Registrar alimento</strong> anota lo que comió una parvada en un día: elija la parvada, el "
      + "artículo (las existencias actuales se ven en el propio selector), la cantidad y la fecha. Las "
      + "existencias se descuentan de las compras más antiguas primero — solo lotes que existían en esa "
      + "fecha — y el costo estimado proviene de los lotes realmente consumidos. El historial de la página "
      + "lista cada alimentación con su costo estimado. En el teléfono, pulse Registrar alimento para abrir "
      + "el formulario y pulse una fila para ver el artículo, costo y nota.",
    feedCorrecting:
      "Los registros de alimento <strong>nunca se editan</strong>: las existencias que consumieron ya están "
      + "en el libro mayor, así que un error se corrige con un <strong>ajuste</strong> de Inventario en el "
      + "lote afectado (con motivo), que queda visible junto al original.",
    feedDailyEntry:
      "La página de <strong>Entrada diaria</strong> muestra de un vistazo el alimento y el agua del día de "
      + "la parvada seleccionada, con enlace aquí. Un registro de alimento o agua hecho cuando ya existe la "
      + "entrada de ese día también recuerda esa entrada — los hechos antes quedan sin enlazar a propósito; "
      + "el día en sí es lo que los une.",
    waterModes: "Elija Cantidad directa para introducir una cantidad o Lecturas del medidor para introducir las lecturas inicial y final. Comprobación de la lectura muestra el Resultado antes de registrar.",
    waterHeading: "Agua",
    waterRecording:
      "Registre lo que bebió cada lote por día: una cantidad directa (litros o galones) o <strong>lecturas "
      + "de medidor</strong> — la cantidad es entonces la diferencia del medidor (final − inicial). En el "
      + "teléfono, pulse Registrar agua para abrir el formulario y una fila para ver Fuente, lecturas, nota y corrección.",
    waterCorrecting:
      "Los registros de agua no tienen existencias detrás, así que los errores se corrigen "
      + "<strong>corrigiendo el registro directamente</strong> (el botón \"corregir\", solo para "
      + "administradores) — sin asientos de compensación. El lote y la fecha son fijos: si se eligió mal, "
      + "regístrelo de nuevo bajo el correcto.",
    waterLifecycle:
      "Misma regla de ciclo de vida que en todas partes: los lotes agotados aceptan retroactivos hasta su "
      + "fecha de agotamiento, los archivados no aceptan nada.",

    salesHeading: "Clientes y ventas",
    salesCustomerEdit:
      "Los datos de un cliente (nombre, teléfono, correo electrónico, dirección, nota) se pueden editar en "
      + "cualquier momento desde la página Clientes.",
    salesCustomerLink:
      "El nombre de un cliente en la página Clientes y en el panel es un enlace a Ventas, filtrado a los "
      + "pedidos de ese cliente.",
    salesDrafts:
      "Los pedidos comienzan como <strong>borradores</strong>. Agregue líneas eligiendo un "
      + "<strong>producto</strong>, una unidad empacada (docena, cartón, …), una cantidad entera, y un "
      + "precio por unidad, precargado desde el valor predeterminado del producto convertido a la "
      + "unidad de <strong>Por</strong> (un huevo a $0.45 es $13.50 por bandeja) y con decimales "
      + "permitidos. Edite libremente, o <strong>cancele</strong>, que conserva el borrador en modo de solo "
      + "lectura. La cantidad cuenta <strong>unidades, no huevos</strong>. El campo indica la unidad y "
      + "muestra el total de huevos resultante mientras escribe, así que 2 bandejas se leen como 60 huevos, "
      + "no 60 bandejas. Cada línea recuerda cuántos huevos contenía su unidad cuando se agregó, así que "
      + "redefinir un cartón más tarde nunca cambia pedidos antiguos. Si el pedido aún se está cargando, "
      + "<strong>cerrar</strong> mantiene el panel cerrado, y <strong>abrir</strong> de nuevo lo vuelve a "
      + "mostrar. Al actualizar un pedido, la edición termina si el pedido ya no es un borrador o la línea "
      + "desapareció. Los campos sin editar adoptan los valores recibidos. Los que tienen cambios sin "
      + "guardar se conservan y bloquean guardar si la cantidad o el precio recibidos cambiaron. Elija "
      + "<strong>recargar línea</strong> para reemplazar ambos campos con los últimos valores recibidos. "
      + "Aquí no se detectan cambios posteriores a la última consulta. "
      + "En el teléfono la lista de pedidos ocupa dos líneas por pedido — fecha, cliente y total arriba, "
      + "luego estado, pendiente, descuento y referencia — y al tocar una se abren sus detalles con "
      + "<strong>Historial de auditoría</strong> y <strong>abrir</strong>. Los filtros de Estado, Cliente "
      + "y <strong>Solo pendientes</strong> comparten un cuadro <strong>Filtros</strong>, que se abre "
      + "desde los chips sobre la lista.",
    salesListPrice:
      "Cada línea también muestra su <strong>Precio de lista</strong>, el precio del producto cuando se "
      + "agregó la línea, junto a un <strong>Descuento</strong> calculado a partir de él. Ese Descuento es "
      + "un monto y un porcentaje cuando la línea se vendió por debajo de la lista, <strong>Sobre el precio "
      + "de lista</strong> cuando se vendió por encima, y \"Sin precio de lista\" cuando no hay nada "
      + "comparable con qué medirla. Una línea tomada antes de que la granja empezara a guardar precios de "
      + "lista dice \"Precio de lista no registrado\", lo que significa que nadie puede saber si llevó "
      + "descuento. Una línea vendida por debajo de la lista se marca de tres maneras, para que siga siendo "
      + "legible en una impresión en escala de grises. Lleva una etiqueta <strong>Por debajo de "
      + "lista</strong> junto al producto, su Precio de lista tachado y una fila con color de fondo. El "
      + "<strong>Descuento</strong> del pedido se totaliza justo encima del total del pedido, como un monto "
      + "y un porcentaje del precio de lista. Cuando parte del pedido no tiene precio de lista, el total lo "
      + "indica en lugar de pretender abarcarlo. La lista de pedidos lleva la misma cifra en su propia "
      + "columna <strong>Descuento</strong>, así que un pedido con descuento se ve sin abrirlo, y un pedido "
      + "cuyas líneas se tomaron todas antes de que se registraran los precios de lista se lee allí como "
      + "\"Precio de lista no registrado\", nunca como cero.",
    salesDiscountCeiling:
      "Su granja puede limitar cuánto descuento puede dar. Cuando lo hace, la pantalla de Ventas lo "
      + "indica y una línea por encima del límite lleva la etiqueta <strong>Sobre el máximo</strong>, "
      + "con <strong>Confirmar pedido</strong> desactivado hasta que se cambie el precio de la línea. El "
      + "pedido sigue siendo un borrador — no se pone en ninguna cola y no se avisa a nadie, así que "
      + "pídaselo a un propietario o gerente, que puede confirmarlo sin tocarlo. Los propietarios y "
      + "gerentes nunca están limitados. Solo un propietario fija el límite en Configuración de la granja como "
      + "<strong>Descuento máximo</strong>.",
    salesCommitment: "Huevos comprometidos muestra los huevos del pedido, incluidos los cambios de cantidad aún sin guardar. Las existencias solo se asignan al completar Confirmar pedido.",
    salesConfirming:
      "<strong>Confirmar</strong> un pedido asigna existencias reales — los lotes más antiguos primero — y "
      + "es el punto donde el inventario cambia de manos.",
    salesVoiding:
      "Una confirmación errónea se deshace con <strong>Anular</strong> (solo administrador, motivo "
      + "requerido): los huevos regresan exactamente a los lotes de donde vinieron, y el pedido queda "
      + "listado como Anulado. Anular es para errores, no para devoluciones de mercancía entregada. (Los "
      + "pedidos confirmados antes de que existiera el seguimiento de asignación a nivel de lote no pueden "
      + "anularse por su cuenta — consulte a su administrador.)",
    salesPayments:
      "La sección <strong>Pagos</strong> está abierta a Ventas, Gerente y administrador, y solo un "
      + "administrador o gerente puede anular uno. El panel de un pedido confirmado muestra su historial de "
      + "liquidación. Registre allí pagos parciales, cada uno con fecha, monto, método y una referencia "
      + "opcional, hasta que el saldo pendiente llegue a cero. El sobrepago se rechaza. Un pago erróneo se "
      + "<strong>anula</strong>, con un motivo requerido, y el saldo pendiente vuelve a crecer. Un pedido "
      + "con pagos no se puede anular hasta que sus pagos se anulen. La pantalla de Clientes muestra el "
      + "saldo pendiente de cada cliente. La lista de pedidos lleva una columna <strong>Pendiente</strong> "
      + "por pedido, con una casilla <strong>Solo pendientes</strong> que reduce la lista entera, no solo "
      + "las filas en pantalla, a los pedidos que aún deben algo. "
      + "En el teléfono el historial de liquidación ocupa dos líneas por pago, y al tocar uno se abren "
      + "sus detalles, donde un administrador encuentra <strong>anular</strong>.",

    reportsHeading: "Informes",
    reportsProduction:
      "La pestaña <strong>Producción</strong> está disponible para todos. Elija un rango de fechas para "
      + "ver huevos por día, pérdidas, vendibles, con defecto, muertes, y <strong>% de puesta "
      + "diaria</strong>, con totales del período y un desglose por grado. Las entradas en borrador y "
      + "anuladas no cuentan. El % de puesta diaria es huevos recolectados ÷ días-gallina × 100, y divide "
      + "entre los días-gallina de los <strong>lotes que registraron ese día</strong>. Un lote que no envió "
      + "nada no produjo huevos que este informe pueda ver, así que contar sus aves informaría una tasa que "
      + "nada respalda. La columna <strong>Días-gallina</strong> cuenta todas las aves vivas, registradas o "
      + "no, así que la diferencia entre ambas es lo que falta. Un día que nadie registró muestra un guion "
      + "en vez de 0 %. Una cifra por encima del 100 % se marca: una gallina pone como máximo un huevo al "
      + "día, así que más huevos que días-gallina registrados significa que una entrada y el registro de "
      + "aves no coinciden, y hay que revisar el recuento de aves de ese lote. Los mosaicos "
      + "<strong>Vendible %</strong> y <strong>Pérdidas %</strong> dividen los huevos del período en "
      + "inventario y pérdidas, según la opción de venta de los grados Rajado y Sucio, y juntos suman "
      + "100 %. La tabla <strong>Por lote</strong> da el mismo período por lote: una fila por cada lote "
      + "que registró en el rango, con huevos, <strong>Pérdidas</strong>, <strong>Vendible</strong>, "
      + "muertes, <strong>Registrados</strong>, <strong>Huevos contados</strong> y <strong>% días-gallina</strong> "
      + "— y las filas suman los totales del período. La tasa de cada lote sigue las mismas reglas: solo "
      + "días-gallina registrados, sus propios huevos como numerador. Un lote sin exposición registrada "
      + "muestra un guion, nunca 0. Con más de diez lotes, la tabla comienza con los diez de más huevos "
      + "y un botón <strong>Mostrar todos (N)</strong> revela el resto.",
    // #396 — machine-drafted, pending native review (#182).
    reportsCondition:
      "<strong>Con defecto</strong>: huevos rajados y sucios que pasaron a inventario en vez de "
      + "registrarse como pérdida. Se cuentan en <strong>Conteo de huevos</strong>, nunca se clasifican a "
      + "mano, así que no forman parte de <strong>Vendible</strong> — sume ambos para obtener todo lo que "
      + "el día produjo y usted puede vender. El día muestra 0 si esos grados están desactivados en "
      + "Ajustes, y los días registrados antes de activarlos siguen mostrando 0: activar un grado nunca "
      + "reescribe un día pasado.",
    reportsMoney:
      "La pestaña <strong>Dinero</strong> (admin): resumen de ventas de los pedidos del rango (ingresos / pagado / "
      + "pendiente), <strong>Huevos vendidos</strong> — huevos individuales en líneas de huevo confirmadas, "
      + "con el desglose por clasificación — gastos por categoría, <strong>Costo de alimento por docena</strong> "
      + "— costo del alimento del rango dividido entre las docenas recolectadas (huevos oficiales ÷ 12; un rango "
      + "sin huevos muestra un guion). El alimento tomado de un lote sin costo unitario suma cero, así que la "
      + "cifra puede leerse baja — y <strong>ganancia básica</strong> — ingresos confirmados menos gastos "
      + "registrados, sin costo de bienes vendidos.",
    reportsComparison: "Las cifras principales se comparan con el período inmediatamente anterior de igual duración. Las tasas usan puntos porcentuales (pp); los recuentos y el dinero, el cambio porcentual. Si el valor anterior es cero, falta o falla la consulta, no se muestra el cambio.",
    glossaryPreviousPeriodTerm: "Período anterior",
    glossaryPreviousPeriodDef: "El mismo número de días inmediatamente antes del rango del informe. Las tasas se comparan en puntos porcentuales; los recuentos y el dinero, como (actual menos anterior) dividido entre el valor absoluto anterior y multiplicado por 100. Si el valor anterior es cero o falta, no se muestra el cambio.",
    reportsThrottle:
      "<strong>Si se rechaza un informe</strong>: la granja ejecuta solo unos pocos informes a la vez, para "
      + "que una pantalla ocupada no ralentice la aplicación para los demás. Pedir varios al mismo tiempo — "
      + "varias personas abriendo Informes a la vez, o reintentos repetidos — puede responder "
      + "<strong>inténtelo de nuevo en un momento</strong> en lugar de una tabla. No se registró ni se "
      + "perdió nada: presione <strong>reintentar</strong> en la pantalla de Informes un momento después "
      + "y se vuelve a ejecutar con las mismas fechas que eligió.",

    expensesHeading: "Gastos (admin)",
    expensesRecording:
      "Registre el dinero que sale: fecha, categoría, descripción y monto en la moneda de la granja, "
      + "opcionalmente vinculado a un lote. El rango de fechas usa las fechas propias de la granja, no un "
      + "reloj del navegador en otro lugar, y muestra un total acumulado para el período elegido. Las "
      + "categorías se administran en la misma pantalla. Desactivar una la oculta de los gastos nuevos, y "
      + "los ya registrados la conservan. En el teléfono, pulse Agregar gasto para abrir el formulario y "
      + "Gestionar categorías; use los filtros de período y categoría y pulse una fila para ver detalles y acciones.",
    expensesClearingFilters:
      "El rango se abre en el mes actual de la granja. <strong>Borrar filtros</strong>, junto a los controles, "
      + "lo devuelve ahí — está disponible mientras aún se ven filas, no solo cuando un filtro ya lo ocultó "
      + "todo — y cuando el mes está vacío, <strong>Ver todo el historial</strong> amplía la vista a todos los períodos.",
    expensesCorrections:
      "Las correcciones editan el gasto en su lugar (<strong>corregir</strong> en la fila o en sus detalles del teléfono). Si alguien más "
      + "lo corrigió primero, el formulario recarga sus valores y le pide volver a aplicar. La moneda en "
      + "que se registró un gasto nunca cambia.",
    expensesAdminOnly:
      "Los gastos son datos de dinero, así que toda la pantalla — incluida la visualización — es solo "
      + "para administradores, a diferencia de las pantallas de producción donde los trabajadores registran.",

    historyReconciliation: "La línea de Conciliación compara los huevos recolectados menos las pérdidas con los vendibles y clasificados. El signo ≠ indica que las cantidades aún difieren. La mortalidad se cuenta por separado.",
    historyHeading: "Historial",
    historyBrowse:
      "Explore las entradas diarias registradas de más reciente a más antigua, filtradas por lote y rango "
      + "de fechas. La columna de estado muestra la vida de la entrada: Borrador, Enviada, Bloqueada (7+ "
      + "días), Ajustada (pase el cursor para ver el motivo), o Anulada.",
    historyAdminActions:
      "Los administradores corrigen desde aquí: <strong>ajustar</strong> reabre la entrada en el mismo "
      + "formulario de dos pasos que Entrada diaria — mismo conteo vendible, misma ficha de clasificación, "
      + "mismo atajo <strong>poner todo en…</strong> — con motivo requerido; <strong>anular</strong> "
      + "deshace toda la entrada. Las existencias y el libro mayor de aves se actualizan automáticamente.",
    historyDraftEdit:
      "Las filas en borrador tienen un enlace <strong>editar</strong> (todos, no solo administradores) que "
      + "salta de vuelta a la pantalla de Entrada diaria con ese lote y día cargados — los borradores se "
      + "editan ahí, no se ajustan.",

    auditHeading: "Registro de auditoría (admin)",
    auditLog:
      "Todo cambio correctivo, destructivo o de configuración queda en el registro de auditoría "
      + "automáticamente: quién lo hizo, cuándo (UTC), qué afectó, y el motivo cuando se dio uno. Se "
      + "escribe junto con el cambio mismo — una acción fallida no deja rastro, una exitosa siempre lo hace "
      + "— y nunca es editable, por nadie.",
    auditRecordTypeFilter:
      "El filtro \"Tipo de registro\" del registro de auditoría muestra solo los eventos del tipo "
      + "elegido. También reduce las opciones de \"Acción\" a las acciones de ese tipo. Desde y Hasta "
      + "limitan los resultados a los días UTC seleccionados.",
    auditClearingFilters:
      "<strong>Borrar filtros</strong>, junto a esos controles, los restablece todos a la vez. Deja el "
      + "registro en el que llegó: abrir el historial desde el enlace de una fila lo limita a ese registro, "
      + "y ese alcance no es uno de los filtros.",
    auditConnectedApps:
      "Cuando alguien trabaja mediante una <strong>aplicación conectada</strong>, como un asistente de IA "
      + "que aprobó, el evento sigue nombrando a esa persona, y la línea de abajo añade \"mediante\" y el "
      + "nombre de la aplicación. La aplicación eligió su propio nombre, así que léalo como una descripción, "
      + "no como prueba de quién la creó. <strong>Solo acciones mediante aplicaciones conectadas</strong> "
      + "oculta lo que las personas hicieron directamente. Abra un evento y pulse <strong>Mostrar solo</strong> "
      + "seguido del nombre de la aplicación para ver solo las acciones de esa aplicación.",
    auditRecordHistory:
      "Lotes, Grados de huevo, Historial de registro diario, Ventas y Gastos tienen una columna Historial "
      + "que muestra quién creó el registro y cuándo, más quién lo modificó por última vez si alguien lo "
      + "hizo. Se lee del mismo registro de auditoría, así que no requiere permisos adicionales: si puede "
      + "ver el registro, puede ver su historial.",
    auditRecordHistoryLink:
      "Esa columna es un resumen, no la historia completa. Grados de huevo, Lotes, Historial de registro "
      + "diario, Pedidos de venta y Gastos tienen cada uno un enlace \"Historial de auditoría\" en su propia "
      + "pantalla que abre el registro completo de ese registro: cada cambio correctivo o de configuración, "
      + "no solo la creación y el más reciente, sin tener que buscar en el registro de auditoría global y "
      + "filtrarlo usted mismo. Los Lotes de huevos tienen en cambio un enlace \"Historial de ajustes\" "
      + "similar — más limitado a propósito: solo se registran contra el lote mismo las bajas y los "
      + "reconteos manuales, así que esto muestra eso, no la historia completa del lote.",
    auditRecordHistorySubmit:
      "Guardar un registro diario y enviarlo es un solo acto, no un cambio. Si hace ambas cosas usted, la "
      + "columna Historial lo muestra como creador y no señala ningún cambio. Si otra persona envía su "
      + "borrador, ese envío aparece como el último cambio, así siempre se sabe quién oficializó los números "
      + "del día. En ambos casos la columna indica CUÁNDO se envió, porque ese es el momento en que los "
      + "huevos entraron en existencias. Confirmar un pedido de venta funciona igual y muestra cuándo se "
      + "asignaron las existencias. Corregir un registro ya bloqueado siempre se muestra, aunque usted lo "
      + "haya creado, y cancelar su propio pedido en borrador también. Editar su propio borrador antes de "
      + "enviarlo queda oculto, porque eso es escribirlo. Si otra persona edita su borrador, su cambio sí se "
      + "muestra, para que nunca sea invisible quien puso los números que entraron en existencias. A partir "
      + "de ese momento también se muestran sus propias ediciones posteriores. Si deja los números como "
      + "quería, la columna lo nombra a usted y marca la hora en que lo hizo, no la edición que reemplazó.",
    auditSystemActors:
      "Algunas entradas las hace el sistema y no una persona, y muestran un nombre entre paréntesis en "
      + "lugar de un correo. \"(bootstrap-admin)\" es el comando que creó su primera cuenta de propietario, "
      + "antes de que existiera alguien para hacerlo. \"(provision-account)\" crea una granja nueva y su "
      + "primer propietario antes de que alguien de esa granja pueda iniciar sesión. \"(break-glass)\" es "
      + "el comando de emergencia que restablece una contraseña cuando todos han perdido el acceso. "
      + "\"(suspend-account)\" y \"(reactivate-account)\" dejan toda la granja fuera de línea y la activan "
      + "de nuevo. \"(rename-account)\" cambia el código de granja y registra el código anterior y el "
      + "nuevo. Esos cuatro últimos registran además la máquina desde la que se ejecutaron y el motivo "
      + "indicado, de modo que un restablecimiento de emergencia o un cambio del operador nunca es anónimo. "
      + "\"(clear-passkeys)\" elimina las llaves de acceso antes de desactivarlas o de mover el sitio a otra "
      + "dirección, y registra el motivo indicado. Todo lo demás nombra a la persona que lo hizo.",
    auditRecordHistoryOlder:
      "Los registros creados antes de que esto se agregara no muestran la línea de \"creado por\". No hay "
      + "una entrada de creación en el registro para ellos, y no se inventa ninguna después. Si un registro "
      + "así se modificó luego, ese cambio sí se muestra. La columna Historial queda vacía solo cuando no "
      + "hay absolutamente nada.",

    exportHeading: "Exportar y respaldo (admin)",
    exportCsv:
      "La pantalla de Exportar descarga sus datos como archivos CSV que puede abrir en cualquier hoja de "
      + "cálculo — un conjunto de datos a la vez, o todo de una vez como un zip (el <strong>respaldo "
      + "completo</strong>, con un manifiesto de conteos de filas). Guarde una copia en un lugar seguro "
      + "según su propio calendario; los respaldos automáticos programados llegan en una fase posterior.",
    exportFormats:
      "Las columnas de dinero contienen unidades menores (centavos) más la moneda — valores exactos, no "
      + "formato de presentación. Las fechas son ISO (AAAA-MM-DD), y las marcas de tiempo son UTC.",

    farmSettingsHeading: "Configuración de la granja (solo propietario)",
    farmSettingsIntro:
      "Solo un propietario puede abrir o cambiar <strong>Configuración → Configuración de la granja</strong>. "
      + "Contiene el nombre de la granja y las "
      + "cuatro cosas que deciden cómo se lee todo: <strong>zona horaria</strong>, <strong>configuración "
      + "regional</strong>, <strong>moneda</strong> y <strong>sistema de unidades</strong>. El primer día de "
      + "la semana y los formatos de fecha y hora son opcionales — déjelos en blanco y la configuración "
      + "regional decide. La zona horaria surte efecto en todas partes en el momento en que se guarda; el "
      + "resto se registra contra la granja e influirá en cómo se muestran los montos, las fechas y las "
      + "medidas una vez que ese formato esté disponible.",
    farmSettingsTimezone:
      "La <strong>zona horaria</strong> es el día de la granja. Cada campo que registra <em>cuándo "
      + "sucedió algo</em> se abre en ella y se niega a ir más allá para lo que usted registra, sea cual "
      + "sea el día en el teléfono o la laptop que tiene en la mano. Esos campos son entrada diaria, lotes, "
      + "agua, uso de alimento, compras de existencias, gastos, pedidos y pagos. Así, un dispositivo "
      + "adelantado a la granja no puede ofrecer una fecha que el guardado luego rechace. Las fechas "
      + "destinadas a caer en el futuro no tienen tope, como la <strong>fecha de vencimiento</strong> de un "
      + "artículo en existencia.",
    farmSettingsCurrency:
      "La <strong>moneda</strong> se bloquea en el momento en que la granja registra su primer monto — una "
      + "venta, un pago, un gasto, un producto con precio, o dinero gastado en alimento. El campo se "
      + "muestra bloqueado con el motivo en lugar de dejarle escribir un código que sería rechazado. Nada "
      + "de lo ya registrado se vuelve a fijar de precio jamás, que es exactamente por qué se bloquea.",
    farmSettingsLogo:
      "El <strong>logotipo</strong> reemplaza la marca de Cluckwork en la barra lateral para todos en la "
      + "granja. PNG, JPEG o WebP, hasta el límite de tamaño mostrado en la pantalla (2 MB por defecto) y "
      + "4096 píxeles por lado. Las imágenes animadas se rechazan en lugar de aplanarse. Lo que se guarda "
      + "es una copia reconstruida: los detalles de cámara y ubicación se eliminan al ingresar — una foto "
      + "tomada en un teléfono lleva dónde se tomó, y para una granja eso es su dirección. Elimínelo y la "
      + "barra lateral vuelve a la marca de Cluckwork.",
    farmSettingsDateTimeFormat:
      "<strong>Formato de fecha</strong> y <strong>formato de hora</strong> ofrecen algunas opciones "
      + "comunes en un menú desplegable. Para algo que no esté en la lista, elija "
      + "<strong>Personalizado…</strong> y escriba el suyo. Toda fecha en una lista se muestra con el "
      + "formato de fecha, y sin uno definido, con la forma corta propia de la configuración regional de la "
      + "granja. Esas listas son registros diarios, lotes de huevos, pedidos, pagos, gastos, registros de "
      + "alimento y agua, e informes, así que abra cualquiera de ellas para ver un valor personalizado. Las "
      + "opciones predefinidas son siempre seguras. Nada muestra una hora mediante el formato de hora "
      + "todavía, así que un valor de hora personalizado incorrecto no sería visible hoy.",
    farmSettingsSquareLogo:
      "El logotipo se muestra en la barra lateral más o menos con la altura de una línea de texto. Tanto "
      + "una marca simple y bien recortada como un <strong>logotipo ancho</strong> se ven bien ahí — un "
      + "logotipo ancho conserva su forma y aprovecha el espacio horizontal en vez de quedar aplastado en "
      + "un cuadrado. Lo que no funciona a ese tamaño es una imagen detallada o una escena cargada: se "
      + "reduce a algo ilegible. Use el banner de la granja para una imagen detallada, donde se muestra a "
      + "tamaño completo.",
    farmSettingsBanner:
      "El <strong>banner</strong> es una segunda imagen, independiente, que se muestra a tamaño completo "
      + "en una pantalla de bienvenida justo después de iniciar sesión, una vez por sesión — una imagen "
      + "ancha o detallada funciona bien aquí, a diferencia del logotipo pequeño de la barra lateral. Tiene "
      + "su propio límite de tamaño (5 MB por defecto) y su propia presencia: una granja puede tener un "
      + "logotipo, un banner, ambos, o ninguno. Si no hay ninguno configurado, se omite la pantalla de "
      + "bienvenida.",
    farmSettingsCountingUnit:
      "<strong>Unidad de conteo de la entrada diaria</strong> establece cuánto cuentan los botones +/− de "
      + "la pantalla de entrada para todos en la granja — un huevo, o una unidad de empaque como Tray (30 "
      + "por toque). Solo se pueden elegir unidades con una definición activa de huevos por unidad en la "
      + "pantalla de Productos, y cada persona puede anularla para sí misma en su pantalla de Cuenta.",
    farmSettingsWorkerSaleAllocation:
      "<strong>Asignación de ventas del trabajador</strong> controla de qué lotes de huevo puede tomar stock "
      + "la venta de un Trabajador restringido al confirmar un pedido: solo parvadas asignadas (predeterminado) "
      + "o todas las parvadas de la granja. Las confirmaciones de Propietario, Gerente y Ventas siempre son "
      + "de toda la granja, sin importar este ajuste (Solo lectura no puede confirmar una venta).",
    farmSettingsMaxDiscount:
      "<strong>Descuento máximo</strong> es el mayor descuento que un usuario de Ventas o Trabajador "
      + "puede poner en una línea de venta, como porcentaje entero del precio de lista de esa línea. "
      + "Déjelo en blanco para no poner límite. <strong>0 no es lo mismo que en blanco</strong>: "
      + "significa que el personal de ventas no puede dar ningún descuento. Los propietarios y gerentes "
      + "no están limitados por él y pueden confirmar un pedido que lo supere.",

    farmPaletteHeading: "Paleta de la granja",
    farmPaletteIntro:
      "La configuración de la granja permite a un propietario elegir el color de acento usado en toda la "
      + "aplicación para todos en la granja: Berenjena, Bosque, Pizarra o Terracota. Al seleccionar una "
      + "paleta, se ve una vista previa en toda su aplicación sin guardarla. Seleccione Guardar configuración "
      + "para conservarla para todos; al salir o si falla el guardado, vuelve la paleta guardada. Cada "
      + "dispositivo también recuerda la paleta de cada granja, por lo que el color propio de una granja "
      + "puede aparecer en la pantalla de inicio de sesión antes de que alguien inicie sesión: al abrir el "
      + "enlace de esa granja, o cuando el dispositivo recuerda exactamente una granja. Un dispositivo que "
      + "recuerda varias granjas muestra el color predeterminado hasta que inicie sesión, y Olvidar esta "
      + "granja elimina el color recordado de esa granja junto con su código.",
    farmPaletteLightNight:
      "El modo claro y nocturno son independientes y personales. Cada persona elige el suyo con el "
      + "interruptor en la barra lateral, en cada dispositivo, y la paleta de la granja nunca lo anula — "
      + "cada paleta está diseñada para funcionar en ambos.",

    accountHeading: "Su cuenta",
    accountPassword:
      "<strong>Cambiar contraseña</strong> requiere su contraseña actual y cierra la sesión en sus otros "
      + "dispositivos — todos los roles pueden hacerlo por sí mismos. Si tiene una llave de acceso y puede "
      + "usarse en esta dirección web, <strong>Cambiar contraseña</strong> confirma con su llave de acceso al "
      + "enviar (o use <strong>Usar un código de autenticación</strong> si también tiene una aplicación de "
      + "autenticación); si solo tiene la aplicación, pide un código.",
    accountLanguage:
      "<strong>Idioma</strong> cambia la interfaz solo para usted, de inmediato, en cada dispositivo donde "
      + "inicie sesión. La primera vez que cambia a un idioma en un dispositivo, necesita conexión a "
      + "internet. Después, también funciona sin conexión.",
    accountCountingUnit:
      "<strong>Unidad de conteo de la entrada diaria</strong> — cuánto cuentan SUS toques de +/−, "
      + "anulando el valor predeterminado de la granja en Configuración. Elija una unidad de empaque como "
      + "Tray para contar por bandeja, o siga el predeterminado de la granja para que un cambio posterior "
      + "en toda la granja le aplique automáticamente.",
    accountSecurity:
      "<strong>Seguridad</strong> activa la autenticación en dos pasos con <strong>Configurar</strong>: escanee "
      + "el código QR con su aplicación de autenticación, ingrese su código y guarde los diez códigos de "
      + "recuperación que muestra una sola vez. "
      + "Siguen en pantalla, aunque vaya a otra página, hasta que marque que los guardó. "
      + "También se quitan si inicia o cierra sesión en otra pestaña, o si termina su sesión, y entonces "
      + "<strong>Regenerar</strong> le da un juego nuevo. Una vez activada, <strong>Regenerar</strong> reemplaza sus "
      + "códigos de recuperación, <strong>Reemplazar aplicación de autenticación</strong> pasa Cluckwork a un "
      + "teléfono nuevo y <strong>Desactivar</strong> la quita. Cada acción confirma primero que es usted: con su "
      + "llave de acceso si tiene una y las llaves de acceso pueden usarse en esta dirección web (mostrando "
      + "\"Use su llave de acceso para confirmar esta acción.\" sobre el botón de la acción, con <strong>Usar "
      + "contraseña y código de autenticación</strong> si también tiene la aplicación), con su contraseña y un "
      + "código si solo tiene autenticación en dos pasos, o solo con su contraseña si no tiene ninguna. "
      + "Activarla, reemplazar la aplicación y desactivarla cierran la sesión en sus otros dispositivos y "
      + "aplicaciones conectadas. Si tiene una llave de acceso, <strong>Desactivar</strong> se oculta donde no se "
      + "pueden usar llaves de acceso en esta dirección web, porque su aplicación de autenticación es el único "
      + "segundo factor que funciona aquí.",
    accountPasskeys:
      "Las <strong>Llaves de acceso</strong>, en la misma sección, le permiten iniciar sesión con su huella, su cara "
      + "o el PIN del dispositivo cuando las llaves de acceso están activadas en esta dirección web. "
      + "<strong>Añadir llave de acceso</strong> confirma primero que es usted — con una llave de acceso existente "
      + "si tiene una, con su contraseña y un código si la autenticación en dos pasos está activada, o solo con su "
      + "contraseña — y después usted nombra la llave de acceso y su navegador la crea. "
      + "Puede tener hasta cinco. <strong>Renombrar</strong> cambia un nombre, y <strong>Quitar</strong> confirma "
      + "que es usted de la misma manera. Añadir su primera llave de acceso con la autenticación en dos pasos "
      + "desactivada, y quitar una llave de acceso, cierran la sesión en sus otros dispositivos y aplicaciones "
      + "conectadas; este dispositivo sigue con la sesión iniciada. Una llave de acceso solo funciona en la "
      + "dirección web donde se creó, así que si la granja usa más de una dirección, cada llave de acceso muestra "
      + "la suya. Mientras las llaves de acceso están desactivadas en esta dirección, la lista conserva solo "
      + "<strong>Quitar</strong>, y un usuario que solo tiene llaves de acceso ve un aviso con el botón de "
      + "confirmación deshabilitado donde no puede usar una llave de acceso. Donde las llaves de acceso están "
      + "activadas, un propietario con una sola llave de acceso y sin aplicación de autenticación ve una sugerencia para añadir un respaldo. "
      + "Quien omita la sugerencia única al iniciar sesión con <strong>Ahora no</strong> puede añadir una llave de acceso aquí en cualquier momento.",
    // #1281/#1443 — every Owner must set up a passkey or two-factor authentication.
    accountOwnerTwoFactor:
      "Los <strong>propietarios</strong> deben configurar una llave de acceso o la autenticación en dos pasos. "
      + "Hasta su fecha límite, el <strong>Panel</strong> y la pantalla <strong>Cuenta</strong> muestran la fecha "
      + "y la hora para configurarla, con <strong>Configurar</strong>. Cuando las llaves de acceso están activadas "
      + "en esta dirección web, <strong>Configurar</strong> abre <strong>Cuenta</strong> › <strong>Seguridad</strong> "
      + "para que pueda elegir <strong>Añadir llave de acceso</strong> o <strong>Configurar</strong>; mientras "
      + "están desactivadas, abre directamente la configuración de la aplicación de autenticación. Después de la "
      + "fecha límite, Cluckwork muestra solo la pantalla de configuración <strong>Proteger su cuenta</strong> — "
      + "que ofrece <strong>Configurar una llave de acceso</strong> (cuando las llaves de acceso están activadas y "
      + "son compatibles aquí) y <strong>Configurar la autenticación en dos pasos</strong> — hasta que alguna "
      + "esté configurada, y luego abre la página que pidió. Configúrela antes de la fecha límite: cuando se abre "
      + "la pantalla de configuración, se pierden los cambios aún no guardados en la pantalla donde estaba, y debe "
      + "ingresarlos de nuevo después de la configuración. Mientras sea obligatoria, un propietario debe mantener al "
      + "menos un factor: <strong>Desactivar</strong> se oculta si no tiene ninguna llave de acceso (y para "
      + "cualquier usuario con una llave de acceso, <strong>Desactivar</strong> también se oculta donde no se "
      + "pueden usar llaves de acceso en esta dirección web), y <strong>Quitar</strong> se oculta en su última llave de acceso "
      + "si no tiene aplicación de autenticación. Otro propietario aún puede quitar las llaves de acceso de un "
      + "propietario en la pantalla <strong>Usuarios</strong>.",

    installHeading: "Instalar en un teléfono",
    installIntro:
      "Cluckwork se puede agregar a la pantalla de inicio de un teléfono o tableta, donde obtiene su "
      + "propio ícono y se abre en su propia ventana sin las barras del navegador — más espacio para las "
      + "pantallas de entrada y más rápido de alcanzar en el galpón. Es la misma aplicación, no una "
      + "descarga separada, así que no hay nada que actualizar desde una tienda de aplicaciones.",
    installSteps:
      "<strong>Android (Chrome):</strong> abra el menú y elija <strong>Instalar aplicación</strong> o "
      + "<strong>Agregar a pantalla de inicio</strong>. <strong>iPhone/iPad (Safari):</strong> toque "
      + "<strong>Compartir</strong>, luego <strong>Agregar a pantalla de inicio</strong>.",
    installHttps:
      "Instalar solo se ofrece a través de una dirección segura (<strong>https</strong>). Si su granja "
      + "accede a Cluckwork en una dirección <strong>http</strong> simple, la opción no aparecerá. Nada "
      + "está roto, y la aplicación funciona exactamente como en el navegador.",
    installOffline:
      "Instalar <strong>no</strong> hace que la aplicación funcione sin conexión. Todavía necesita una "
      + "conexión para cargar y guardar; solo las propias pantallas de la aplicación se guardan en el "
      + "dispositivo para que inicie rápido. Registrar sin conexión es trabajo planeado, no algo que "
      + "instalar active.",
    installNewVersion:
      "Cuando se publica una nueva versión verá <strong>\"Una nueva versión de Cluckwork está "
      + "lista\"</strong>. Espera a que usted esté listo en lugar de recargar mientras está escribiendo — "
      + "presione <strong>Recargar</strong> cuando le convenga, o <strong>Más tarde</strong> y volverá a "
      + "preguntar la próxima vez. No se pierde nada por dejarlo.",

    mistakesHeading: "Corregir errores",
    mistakesIntro:
      "Cada corrección en esta tabla necesita un inicio de sesión de administrador (vea \"Quién puede "
      + "hacer qué\") — los trabajadores registran, los administradores corrigen. La única excepción: un "
      + "<em>borrador</em> todavía se está registrando, no corrigiendo, así que los trabajadores editan sus "
      + "propios borradores.",
    mistakesTableMistakeHeader: "Error",
    mistakesTableFixHeader: "Corrección",

    mistakesRow1Mistake: "Agotó o archivó el lote equivocado",
    mistakesRow1Fix: "Lotes → <strong>Reactivar</strong> (totalmente reversible)",

    mistakesRow2Mistake: "Conteo de aves incorrecto",
    mistakesRow2Fix: "Lotes → libro mayor de aves → <strong>Ajuste</strong> (en cualquier dirección)",

    mistakesRow3Mistake: "Confirmó el pedido de venta equivocado",
    mistakesRow3Fix:
      "Ventas → abra el pedido → <strong>Anular pedido</strong> (las existencias regresan a sus lotes; "
      + "motivo requerido). Si se registraron pagos en él, anúlelos primero.",

    mistakesRow4Mistake: "Registró un pago incorrecto",
    mistakesRow4Fix:
      "Ventas → abra el pedido → pagos → <strong>anular</strong> (motivo requerido): la fila se conserva y "
      + "el saldo pendiente vuelve a crecer.",

    mistakesRow5Mistake: "<em>Cantidad</em> incorrecta en una compra de alimento / alimento echado a perder",
    mistakesRow5Fix:
      "Inventario → abra el artículo → <strong>Corregir existencias</strong> (Ajuste o Descarte contra el "
      + "lote; motivo requerido). Solo las cantidades son corregibles — un costo, fecha o número de lote "
      + "incorrecto aún no se puede corregir, así que verifique eso antes de guardar.",

    mistakesRow6Mistake: "Uso de alimento sobre o subregistrado",
    mistakesRow6Fix:
      "Mismo formulario de corrección: un Ajuste positivo devuelve al lote las existencias usadas de más "
      + "(hasta lo que recibió); uno negativo elimina existencias subregistradas. El registro de uso en sí "
      + "y su estimación de costo permanecen como se registraron — las correcciones arreglan las "
      + "existencias, no el historial.",

    mistakesRow7Mistake: "Registro de agua incorrecto",
    mistakesRow7Fix:
      "Agua → <strong>corregir</strong> en el registro — cantidades, fuente, medidores y nota se editan en "
      + "su lugar (sin existencias detrás del agua). El lote y la fecha son fijos: si se eligió mal, "
      + "regístrelo de nuevo bajo el correcto.",

    mistakesRow8Mistake: "Números incorrectos en una entrada diaria <em>enviada</em>",
    mistakesRow8Fix:
      "Historial → <strong>ajustar</strong> (admin) — totales, pérdidas, mortalidad y desglose por grado, "
      + "con un motivo requerido. Los grados corregidos deben sumar exactamente la cantidad vendible "
      + "corregida, la misma regla que usa Enviar, y <strong>Guardar ajuste</strong> se bloquea hasta que "
      + "coincidan. Las existencias y el libro mayor de aves se actualizan para coincidir automáticamente, "
      + "pero los huevos ya vendidos nunca se pueden descontar: reducir un grado por debajo de lo vendido se "
      + "rechaza. Los valores anteriores permanecen visibles en la entrada.",

    mistakesRow9Mistake: "Toda la entrada <em>enviada</em> está equivocada (lote o día incorrecto)",
    mistakesRow9Fix:
      "Historial → <strong>anular</strong> (admin, motivo requerido): sus lotes de huevos se vacían, sus "
      + "muertes se revierten en el libro mayor de aves, y la entrada se conserva como Anulada. Se rechaza "
      + "si alguno de sus huevos ya se vendió — anule la venta primero. Anular libera el día: la entrada "
      + "correcta puede entonces registrarse para el mismo lote y fecha.",

    mistakesRow10Mistake: "Error en una entrada u orden en <em>borrador</em>",
    mistakesRow10Fix:
      "Edítela — los números del borrador, las líneas de grado y las líneas de pedido son todas editables "
      + "(entradas en borrador: Historial → <strong>editar</strong> salta a la pantalla de Entrada diaria "
      + "con el día cargado). El lote/fecha de una entrada y el cliente/fecha de un pedido son fijos, sin "
      + "embargo: si se eligió mal, simplemente regístrelo de nuevo bajo el correcto (y cancele el pedido "
      + "en borrador equivocado).",

    // machine-drafted (#182) — pending native review. Task 33 (B6b): the
    // glossary table (37 rows) + closing repo-note, formal "usted" register
    // matching the rest of this pack. Keys and tags mirror en.ts exactly —
    // catalogParity enforces key-set and tag parity. The
    // "specs/product/GLOSSARY.md" path inside glossaryRepoNote's <code> tag
    // is kept literal (untranslated), per the Task 33 brief.
    glossaryHeading: "Glosario",

    glossaryNavigationTerm: "Navegación",
    glossaryNavigationDef:
      "En una computadora, las pantallas están en la barra lateral izquierda. En un teléfono, Panel es la "
      + "primera de cuatro pestañas inferiores. Las demás pantallas están bajo Más.",

    glossaryPageLoadingTerm: "Carga de página",
    glossaryPageLoadingDef:
      "El breve mensaje que aparece mientras Cluckwork abre una pantalla que aún no se ha cargado. La navegación sigue disponible y el mensaje desaparece cuando la pantalla está lista.",

    glossarySelectedRecordInspectorTerm: "Inspector del registro seleccionado",
    glossarySelectedRecordInspectorDef:
      "En las pantallas Clientes, Productos, Grados, Lotes y Usuarios, al hacer clic o activar una fila se "
      + "muestran sus detalles completos en un panel anclado en la parte inferior de la lista, en lugar de una "
      + "ventana emergente. La tabla de arriba sigue desplazándose por su cuenta y la fila seleccionada queda "
      + "marcada visiblemente. "
      + "Cerrar inspector o Escape borra la selección y devuelve el foco a esa fila. "
      + "En un teléfono, las acciones de la fila están en el inspector; en pantallas más grandes también aparecen en la fila. "
      + "En Usuarios, seleccione la fila de otro usuario para acceder a contraseña, "
      + "cambiar correo, lotes, restablecer dos pasos y deshabilitar o habilitar en este panel.",

    glossarySearchablePickerTerm: "Selector de búsqueda",
    glossarySearchablePickerDef:
      "El control de escribir-para-buscar que se usa en los campos de nombre de parvada y de cliente. "
      + "Escribir explora resultados sin cambiar su elección actual; presione <strong>Entrar</strong> o haga "
      + "clic en un resultado para elegirlo, o <strong>Escape</strong> para cancelar y conservar la elección "
      + "anterior. <strong>Cargar más</strong> obtiene más resultados, y <strong>Reintentar</strong> repite "
      + "una búsqueda o Cargar más que haya fallado. Un nombre recordado o enlazado que ya no se puede "
      + "encontrar se muestra como <strong>No disponible</strong>.",

    glossaryOperationalDayTerm: "Día operativo",
    glossaryOperationalDayDef:
      "Las fechas significan el día calendario de su granja, calculado según la zona horaria propia de la "
      + "granja y no la de un reloj en otro lugar. Es el mismo \"hoy\" en todas partes: lo que cuenta como "
      + "fecha futura al registrar trabajo, cuándo salen los huevos de un período de retiro, qué huevos "
      + "puede tomar una venta, el día en que se agota o archiva un lote, y el rango en que se abren los "
      + "informes. Todo campo que registra CUÁNDO OCURRIÓ ALGO se abre en ese día y no permite ir más "
      + "allá, sin importar en qué día esté el dispositivo que tiene en la mano. Las fechas que deben caer "
      + "en el futuro no tienen ese límite — la fecha de vencimiento de un artículo en existencia.",

    glossaryInstallToHomeScreenTerm: "Instalar en la pantalla de inicio",
    glossaryInstallToHomeScreenDef:
      "Agregar Cluckwork a la pantalla de inicio de un teléfono o tableta desde el navegador, para que "
      + "tenga su propio ícono y se abra en su propia ventana sin las barras del navegador. Es la misma "
      + "aplicación, no una descarga aparte — nada que actualizar desde una tienda de aplicaciones. Solo se "
      + "ofrece por una dirección segura (https), y <strong>no</strong> hace que la aplicación funcione sin "
      + "conexión: todavía necesita conexión para cargar y guardar.",

    glossaryNewVersionReadyTerm: "Hay una nueva versión disponible",
    glossaryNewVersionReadyDef:
      "Después de un lanzamiento, una aplicación instalada detecta la nueva versión en segundo plano y "
      + "pregunta antes de cambiar, en lugar de recargar mientras está escribiendo. Presione Recargar "
      + "cuando le convenga, o Más tarde y volverá a preguntar la próxima vez. No se pierde nada por "
      + "dejarlo — la aplicación en ejecución sigue funcionando hasta que acepte.",

    glossaryTooManyReportsTerm: "Demasiados informes a la vez",
    glossaryTooManyReportsDef:
      "La granja ejecuta solo unos pocos informes al mismo tiempo, para que una pantalla ocupada no "
      + "ralentice la aplicación para todos. Por encima de eso, un informe responde pidiendo que lo "
      + "intente de nuevo en un momento en lugar de esperar en cola. No se registra ni se pierde nada — "
      + "presione reintentar en la pantalla de Informes un momento después; se vuelve a ejecutar con las "
      + "mismas fechas que eligió. Cada granja tiene su propio margen, así que los informes de otra granja "
      + "nunca consumen el suyo.",

    // #532 — the login screen asks for it before the email, because one
    // email can belong to several farms.
    // (machine-drafted, pending native review)
    glossaryFarmCodeTerm: "Código de granja",
    glossaryFarmCodeDef:
      "El código corto que identifica a su granja en la pantalla de inicio de sesión. Lo escribe antes "
      + "que su correo electrónico, porque la misma dirección puede existir en varias granjas y solo el "
      + "código indica a cuál se refiere. Está en minúsculas. Rara vez cambia, pero un operador puede "
      + "cambiarlo si lo solicita, y a partir de entonces inicia sesión con el código nuevo. La pantalla de "
      + "inicio de sesión recuerda las últimas 10 granjas con las que ha iniciado sesión en este "
      + "dispositivo, la más reciente primero, y las ofrece en un selector aunque solo recuerde una, para "
      + "que normalmente no tenga que volver a escribir el código. Cada granja recordada puede olvidarse "
      + "individualmente con su control Olvidar, tras una confirmación. Eso elimina solo esa granja de este "
      + "dispositivo y no borra nada más, ni su idioma, ni su tema, ni ninguna otra preferencia. Un enlace "
      + "como /login?farm=<code> rellena el código por usted y omite la lista. Iniciar sesión con una llave de "
      + "acceso, donde las llaves de acceso están activadas en esta dirección web, no necesita código de granja "
      + "porque la llave indica su granja. Si no sabe el código de su granja, pregunte a su administrador, que "
      + "puede consultarlo.",

    glossaryLoginEmailTerm: "Correo de inicio de sesión",
    glossaryLoginEmailDef:
      "La dirección que se usa con un código de granja para iniciar sesión. Un propietario puede reemplazarla "
      + "de inmediato en la pantalla Usuarios; la dirección anterior deja de funcionar, terminan las sesiones "
      + "abiertas y no se envía ningún correo de confirmación.",

    // #533 (machine-drafted, pending native review)
    glossaryFarmProvisioningTerm: "Aprovisionamiento de granja",
    glossaryFarmProvisioningDef:
      "El comando exclusivo para operadores que crea una granja nueva, sus categorías de huevos y "
      + "conversiones de unidades empacadas predeterminadas, y su primer propietario en una sola transacción. "
      + "La granja comienza en UTC; después de que el propietario cambie la contraseña de un solo uso en el "
      + "primer inicio de sesión, selecciona la zona horaria IANA de la granja en Configuración. "
      + "Se ejecuta fuera de la aplicación; los usuarios de la granja no lo invocan.",

    glossaryTooManySignInAttemptsTerm: "Demasiados intentos de inicio de sesión",
    glossaryTooManySignInAttemptsDef:
      "El inicio de sesión tiene un límite de frecuencia para frenar los intentos de adivinar contraseñas: "
      + "demasiados intentos desde un mismo lugar en pocos minutos se rechazan con este mensaje hasta que "
      + "pasa un breve período de espera. Nunca afecta a una sesión que ya inició.",

    // #532 (machine-drafted, pending native review)
    glossaryForcedReauthTerm: "Varias granjas en un navegador",
    glossaryForcedReauthDef:
      "Cada granja tiene una cookie de sesión segura independiente, por lo que una granja no puede sobrescribir "
      + "ni borrar la sesión de otra. Una pestaña recuerda la granja elegida al recargar. Si una pestaña sin una "
      + "granja recordada encuentra varias sesiones, vuelve al inicio de sesión en lugar de adivinar; elija "
      + "el código de la granja que desea.",

    // #308/#356/#360 (machine-drafted, pending native review)
    glossaryAppConsentTerm: "Conectar una aplicación",
    glossaryAppConsentDef:
      "Aprobar que una aplicación externa, como un asistente de IA, actúe como usted. Ve lo que pide, "
      + "desmarca lo que no quiere y confirma con <strong>Permitir</strong>; nunca puede hacer más que su "
      + "rol. Cada conexión pide confirmación reforzada, y desmarcarlo todo es lo mismo que <strong>Cancelar</strong>. "
      + "Si Cluckwork pudo obtener los datos de la aplicación de su propio sitio web, la pantalla muestra "
      + "<strong>Dominio verificado</strong> y la dirección de ese sitio; si no, dice <strong>Aplicación no "
      + "verificada</strong>. En ambos casos, la aplicación eligió su propio nombre. Para dar nuevos permisos "
      + "a una aplicación, vuelva a conectarla y márquelos: cada permiso nuevo aparece marcado como "
      + "<strong>Nuevo</strong>, y uno que su rol no puede usar, como <strong>Su rol no lo permite</strong>, "
      + "sin casilla. Para quitar un permiso, desconecte la aplicación y vuelva a conectarla. Con una llave de "
      + "acceso (cuando pueden usarse en esta dirección web), la pantalla muestra \"Use su llave de acceso para "
      + "confirmar esta acción.\" sobre <strong>Permitir</strong> (con <strong>Usar contraseña y código de "
      + "autenticación</strong> si también tiene la aplicación); si solo tiene autenticación en dos pasos, pide "
      + "su contraseña y un código; si no tiene ninguna, solo su contraseña. Para un usuario que solo tiene llaves "
      + "de acceso donde no pueden usarse, un aviso explica por qué y <strong>Permitir</strong> queda deshabilitado.",
    glossaryStepUpAuthTerm: "Autenticación reforzada (step-up)",
    glossaryStepUpAuthDef:
      "Una comprobación adicional además de haber iniciado sesión: antes de crear cualquier usuario, "
      + "restablecer la contraseña de cualquier usuario, cambiar el rol de cualquier usuario, cambiar un correo "
      + "de inicio de sesión, deshabilitar un usuario, volver a habilitarlo, restablecer su autenticación en dos "
      + "pasos, quitar sus llaves de acceso, asignar un trabajador a un lote, o "
      + "quitarle a un trabajador la asignación de un lote, la pantalla Usuarios le pide confirmar que es usted "
      + "directamente en el diálogo. Esto confirma que realmente es usted antes "
      + "de otorgar — o retirar — acceso. Los cambios de nombre para mostrar no vuelven a pedirla. "
      + "Con una llave de acceso (cuando pueden usarse en esta dirección web), el diálogo muestra \"Use su llave de acceso para confirmar esta acción.\" sobre el botón normal de la acción, y ofrece Usar contraseña y código de autenticación si también tiene la aplicación. "
      + "Con la autenticación en dos pasos activada y sin llave de acceso, pide su contraseña y un código de autenticación o de recuperación; sin ninguna, solo su contraseña. "
      + "Donde no puede usarse una llave de acceso, un usuario que solo tiene llaves de acceso ve un aviso y el botón de acción queda deshabilitado. "
      + "En Cuenta › Seguridad, Configurar, Reemplazar aplicación de autenticación, Regenerar, Desactivar, Añadir llave de acceso y Quitar en una llave de acceso usan la misma confirmación.",
    glossarySomethingWentWrongScreenTerm: "Pantalla \"Algo salió mal\"",
    glossarySomethingWentWrongScreenDef:
      "Lo que muestra una pantalla cuando encuentra un error, en lugar de quedar en blanco. Los datos "
      + "guardados están seguros — es posible que deba volver a escribir lo que aún estaba ingresando; "
      + "toque Recargar o Volver al panel. \"Detalles del error\" contiene el mensaje para una captura de "
      + "pantalla.",

    glossaryDailyEntryTerm: "Entrada diaria",
    glossaryDailyEntryDef: "El día de un lote: huevos por grado, pérdidas, muertes. Clasificar por encima del total lo eleva para igualarlo. Borrador hasta que se envía.",

    glossaryCaptureStatusTerm: "Estado de captura",
    glossaryCaptureStatusDef: "Si cada lote activo tiene un registro diario de hoy. Recolección de la mañana muestra una fila por lote, primero los que faltan, y cuenta los borradores como registrados. La lista se pagina dentro del panel — seis naves por página en el teléfono, ocho en una pantalla más ancha — así que se puede llegar a todas; la barra de progreso y el recuento de naves abarcan todas, no la página mostrada. Sin registro enlaza al Registro diario de ese lote y ese día.",

    glossaryLayRateStripScaleTerm: "Escala de la franja de tasa de postura",
    glossaryLayRateStripScaleDef: "La franja de Tasa de postura ajusta sus barras al día completo más alto. Cuando ningún día del período está completo, se ajusta al día parcial más alto y dice \"solo días incompletos\" para que las barras nunca se lean como producción total de la granja.",

    glossaryLayRateRangeTerm: "Período de la tasa de postura",
    glossaryLayRateRangeDef: "El período que dibuja la tarjeta Tasa de postura: los últimos 7 o 14 días completos, o un período personalizado de dos fechas de hasta 14 días. La tarjeta dibuja una barra por día y nada más grueso, así que un período más largo se rechaza en el formulario en vez de redibujarse a otra escala. El período siempre termina ayer o antes, la elección se recuerda en este dispositivo, y el % de postura compara el período elegido con el período anterior de la misma duración.",

    glossaryExpandedLayRateChartTerm: "Gráfico ampliado de tasa de postura",
    glossaryExpandedLayRateChartDef: "El control <strong>Ampliar</strong> de la tarjeta Tasa de postura abre el mismo gráfico a pantalla completa, donde <strong>Período</strong> ofrece los últimos 30 días completos o un <strong>Período personalizado…</strong> de hasta 365, recordado aparte del período de la tarjeta. Sobre las barras diarias hay un mapa de todo el período con un recuadro que marca los días en pantalla: desplazar o deslizar las barras mueve el recuadro, y pulsar el mapa desplaza la ventana allí. Los botones de paginación, Re Pág y Av Pág mueven la ventana sin mover la selección. Un período que cabe en pantalla ensancha sus barras hasta ocupar todo el gráfico; uno más largo conserva barras estrechas y se desplaza, y se abre con el día más reciente en el borde derecho. <strong>Volver al panel</strong> o Escape lo cierra y devuelve el foco a Ampliar.",

    glossaryLayRateFlockScopeTerm: "Ámbito de lote de la tasa de postura",
    glossaryLayRateFlockScopeDef: "La tarjeta de Tasa de postura del panel puede mostrar Todos los lotes o un lote elegido. Toda la tarjeta sigue esa elección — la franja, la completitud, el promedio y ambos períodos de comparación de postura — y las cifras vienen del servidor, no de filtrar la vista de Todos los lotes. Los demás paneles del panel no cambian.",

    glossaryEggLotTerm: "Lote de huevos",
    glossaryEggLotDef:
      "Un lote fechado de huevos vendibles de un grado, creado al enviar una entrada. Las existencias son "
      + "la suma de los lotes.",

    glossaryGradeTerm: "Grado",
    glossaryGradeDef:
      "Una categoría de clasificación (tamaño, calidad o personalizada). Los grados vendibles se pueden "
      + "vender.",

    glossaryLowStockFloorTerm: "Mínimo de existencias",
    glossaryLowStockFloorDef:
      "Un punto de aviso opcional por grado, en huevos, que el propietario define en Grados. Cuando las "
      + "existencias disponibles de un grado bajan de su mínimo, Existencias y el Panel lo señalan, "
      + "incluso si el grado se ha agotado del todo. Los huevos restringidos no cuentan para el mínimo, "
      + "porque no se pueden vender. Un grado sin mínimo nunca avisa, y el mínimo de un grado desactivado "
      + "queda fuera de servicio hasta que vuelva a activarse.",

    glossaryEggMovementLedgerTerm: "Libro mayor de movimientos de huevos",
    glossaryEggMovementLedgerDef:
      "El historial línea por línea detrás del saldo de un lote de huevos: producción que entra, ventas "
      + "que salen, correcciones y anulaciones con su signo correspondiente.",

    glossaryStockWriteOffTerm: "Baja de existencias",
    glossaryStockWriteOffDef:
      "Una corrección de Propietario/Gerente que quita huevos perdidos de un lote (roturas, deterioro, consumo "
      + "propio) o aplica un recuento, con motivo obligatorio. Solo cambia el disponible del lote — las cifras "
      + "de producción del día no se tocan. Un recuento puede devolver huevos hasta lo dado de baja previamente.",
    glossaryFifoTerm: "FIFO",
    glossaryFifoDef:
      "\"Primero en entrar, primero en salir\" — las ventas y el uso de alimento siempre toman primero las "
      + "existencias más antiguas.",
    glossaryWorkerSaleAllocationTerm: "Asignación de ventas del trabajador",
    glossaryWorkerSaleAllocationDef:
      "El ajuste de la granja que decide si la confirmación de venta de un Trabajador restringido toma stock "
      + "solo de sus parvadas asignadas (predeterminado) o de toda la granja.",

    glossaryCullTerm: "Descarte",
    glossaryCullDef:
      "Aves retiradas deliberadamente de un lote (vendidas, sacrificadas, regaladas) — no son muertes.",

    glossaryMortalityTerm: "Mortalidad",
    glossaryMortalityDef:
      "Muertes, registradas en la entrada diaria; llegan al libro mayor de aves automáticamente al enviar.",

    glossaryDepleteTerm: "Agotar",
    glossaryDepleteDef:
      "Marcar un lote como sin aves restantes. El historial se conserva; reversible mediante Reactivar.",

    glossaryArchiveTerm: "Archivar",
    glossaryArchiveDef: "Ocultar un lote terminado del trabajo diario. Reversible mediante Reactivar.",

    glossaryWithdrawalRestrictionTerm: "Restricción de retiro",
    glossaryWithdrawalRestrictionDef:
      "Una retención sobre los huevos durante un período de retiro por medicación. Llegará con el "
      + "seguimiento de medicación — todavía nada establece restricciones, así que por ahora gestione los "
      + "períodos de retiro fuera de Cluckwork.",

    glossaryProductTerm: "Producto",
    glossaryProductDef:
      "Lo que usted vende — un producto de huevo apunta a un grado (su fuente de existencias) y lleva una "
      + "unidad de venta y un precio predeterminado.",

    glossaryPackedUnitTerm: "Unidad empacada",
    glossaryPackedUnitDef:
      "Cuántos huevos contiene una docena/bandeja/cartón/caja en su granja. Cada línea de venta conserva "
      + "el conteo con el que se vendió.",
    glossaryCountingUnitTerm: "Unidad de conteo",
    glossaryCountingUnitDef:
      "Cuánto cuenta cada toque de los botones − / + de la entrada diaria — un huevo, o una unidad "
      + "empacada como una bandeja. Predeterminado de la granja en Configuración; su propia elección en su "
      + "pantalla de Cuenta. Los botones muestran la cantidad (−30 / +30) cuando no es uno.",

    glossarySalesLineTerm: "Línea de venta",
    glossarySalesLineDef:
      "Un producto en un pedido: una cantidad entera en unidades de venta, con precio por unidad, y ese "
      + "precio puede tener decimales. Los huevos detrás de ella son la cantidad × el conteo de huevos de "
      + "la unidad. Al actualizar un pedido, la edición termina si el pedido ya no es un borrador o la "
      + "línea desapareció. Los campos sin editar adoptan los valores recibidos. Si hay cambios sin guardar "
      + "y la cantidad o el precio recibidos cambiaron, se conservan sus datos y se bloquea guardar. Elija "
      + "recargar línea para reemplazar ambos campos con los últimos valores recibidos. Aquí no se detectan "
      + "cambios posteriores a la última consulta.",

    glossaryConfirmOrderTerm: "Confirmar (pedido)",
    glossaryConfirmOrderDef:
      "Convierte un pedido en borrador en una venta real y asigna existencias. Solo se deshace anulando.",

    glossaryVoidOrderTerm: "Anular (pedido)",
    glossaryVoidOrderDef:
      "Deshacer una confirmación equivocada — las existencias regresan exactamente a los lotes de donde "
      + "vinieron. Requiere un motivo.",

    glossaryCancelOrderTerm: "Cancelar (pedido)",
    glossaryCancelOrderDef: "Cerrar un borrador que nunca se concretó. No involucra existencias. El enlace cerrar solo oculta el panel; use abrir para verlo de nuevo.",

    glossaryListPriceTerm: "Precio de lista",
    glossaryListPriceDef:
      "El precio del producto en el momento en que se agregó la línea, convertido a la unidad de la línea "
      + "y redondeado hacia arriba a la unidad más pequeña de la moneda, guardado junto con la línea para "
      + "que un cambio de precio posterior nunca reescriba un pedido pasado. \"Sin precio de lista\" "
      + "significa que no había nada comparable con qué medirla, lo cual es un hecho registrado. Una línea "
      + "tomada antes de que la granja empezara a guardar precios de lista muestra \"Precio de lista no "
      + "registrado\". Eso es información que falta y no una respuesta, así que nadie puede decir si la "
      + "línea llevó descuento.",

    glossaryDiscountTerm: "Descuento",
    glossaryDiscountDef:
      "Cuánto se vendió una línea por debajo de su propio precio de lista, mostrado por línea y sumado "
      + "para todo el pedido, como un monto y un porcentaje del valor de lista de las líneas que lo tienen. "
      + "Un pedido que tiene líneas pero ninguna con precio de lista lo dice en lugar de leerse como cero. "
      + "Cuando todas esas líneas son anteriores a los precios de lista, dice que el pedido es anterior a "
      + "ese registro, y basta una línea que simplemente no tenía precio de lista para descartarlo. Un "
      + "pedido sin líneas no tiene nada que medir, así que se lee como una raya en la lista de pedidos, "
      + "sin línea de descuento en el pedido mismo. Esto es distinto del descuento a nivel de pedido que un "
      + "vendedor puede ingresar. Cluckwork calcula este descuento por usted, y nadie lo ingresa nunca a "
      + "mano.",

    glossaryDiscountReasonTerm: "Motivo del descuento",
    glossaryDiscountReasonDef:
      "Por qué se permitió vender un pedido por debajo del precio de lista: Volumen, Mercancía "
      + "dañada, Cliente de larga trayectoria, Aprobado por el gerente u Otro. Se pide al confirmar "
      + "un pedido que tiene una línea con precio inferior al de lista, y solo entonces — un pedido "
      + "vendido al precio de lista o por encima no admite motivo. Otro necesita una nota; los demás "
      + "la admiten si quiere agregarla. Un pedido confirmado antes de que esto existiera no lleva "
      + "motivo, lo que significa que no se registró, no que no se haya dado nada.",

    glossaryDiscountCeilingTerm: "Tope de descuento",
    glossaryDiscountCeilingDef:
      "El mayor descuento que un usuario de Ventas o Trabajador puede poner en una línea de venta. Un "
      + "propietario lo fija en Configuración de la granja como Descuento máximo. Un propietario o gerente "
      + "puede confirmar un pedido que lo supere. Una línea por encima del tope se marca como Sobre el "
      + "máximo, y Confirmar pedido queda bloqueado hasta que se cambie el precio de la línea o un "
      + "propietario o gerente confirme el pedido sin tocarlo. Una granja sin tope no tiene límite. Un tope "
      + "de 0 no es lo mismo que ninguno, porque significa que no se puede dar ningún descuento.",

    glossaryAboveListTerm: "Sobre el precio de lista",
    glossaryAboveListDef: "Una línea que se vendió por más de su propio precio de lista.",

    glossaryOutstandingTerm: "Pendiente",
    glossaryOutstandingDef:
      "Lo que todavía debe un pedido confirmado, es decir su total menos cada pago que no se haya "
      + "anulado. La lista de pedidos lo muestra en su propia columna Pendiente, y Solo pendientes reduce "
      + "la lista a los pedidos que aún deben algo, así que un pedido pagado en parte cuenta como "
      + "pendiente. Un pedido saldado dice Liquidado en lugar de un cero. Los pedidos en borrador, "
      + "cancelados y anulados muestran una raya, porque los pagos solo se aplican a pedidos confirmados y "
      + "por eso no tienen monto pendiente. Anular un pago hace que el monto pendiente vuelva a crecer. "
      + "Solo los usuarios de Ventas, Gerente y propietario ven esta columna.",

    glossaryEggsSoldTerm: "Huevos vendidos",
    glossaryEggsSoldDef:
      "Huevos individuales vendidos en pedidos confirmados del período — líneas de venta en unidades de "
      + "venta × sus huevos por unidad, solo líneas de huevo. La pestaña Dinero de la página Informes "
      + "muestra el total junto a Ingresos, con el desglose por clasificación.",

    // #1298 — machine-drafted, pending native review (#182).
    glossaryFeedCostPerDozenTerm: "Costo de alimento por docena",
    glossaryFeedCostPerDozenDef:
      "El alimento registrado en el período sobre los huevos recolectados, × 12. Solo entradas oficiales — "
      + "los mismos huevos que cuenta el informe de producción — y un período sin huevos muestra un guion. "
      + "El alimento tomado de un lote sin costo unitario suma cero, así que la cifra puede leerse baja. "
      + "Se muestra en la pestaña Dinero de la página Informes.",

    // #1297 — machine-drafted, pending native review (#182).
    glossarySellablePctTerm: "Vendible %",
    glossarySellablePctDef:
      "Los huevos del período que pasaron a inventario — vendibles clasificados a mano más los rajados "
      + "y sucios que resolvieron a un grado — sobre el total de huevos recolectados, × 100. Sigue la "
      + "opción de venta de los grados Rajado y Sucio capturada al enviar: cambiar la casilla nunca "
      + "reescribe un día pasado. Junto con Pérdidas % suma 100; un período sin huevos muestra un guion.",
    glossaryLossPctTerm: "Pérdidas %",
    glossaryLossPctDef:
      "Los huevos del período que nunca pasaron a inventario — rajados, sucios y descartados, menos los "
      + "rajados y sucios que resolvieron a un grado — sobre el total de huevos recolectados, × 100. "
      + "Sigue la opción de venta de los grados Rajado y Sucio capturada al enviar: cambiar la casilla "
      + "nunca reescribe un día pasado. Junto con Vendible % suma 100; un período sin huevos muestra un guion.",
    // #1299 round-1 review — la entrada de la columna % días-gallina; el término
    // es la etiqueta de la columna y la definición la nombra. Machine-drafted,
    // pending native review (#182).
    glossaryHenDayPctTerm: "% días-gallina",
    glossaryHenDayPctDef:
      "Huevos recolectados ÷ días-gallina registrados × 100 (spec §19.3, con la enmienda de #780). Un "
      + "día-gallina es un ave viva durante un día, contada desde el libro de aves, y cada movimiento "
      + "surte efecto desde el día siguiente. El denominador cuenta solo los lotes que registraron el "
      + "día, así que la columna % días-gallina muestra un guion — no 0 — cuando nadie registró. El "
      + "informe de producción la muestra por día y por lote (los huevos de cada lote sobre sus propios "
      + "días-gallina registrados), y para todo el período como huevos del período ÷ días-gallina "
      + "registrados del período — no un promedio de los porcentajes diarios.",

    glossaryInventoryItemTerm: "Artículo de inventario",
    glossaryInventoryItemDef:
      "Una entrada del catálogo para algo que usted almacena (alimento, suplementos…), con una unidad de "
      + "medida fija.",

    glossaryInventoryLotTerm: "Lote de inventario",
    glossaryInventoryLotDef:
      "Un lote recibido de un artículo, con su propio costo. Existencia disponible = suma de los lotes.",

    glossaryInventoryMovementLedgerTerm: "Libro mayor de movimientos de inventario",
    glossaryInventoryMovementLedgerDef:
      "El rastro de solo adición de cada cambio en las existencias de alimento/suministros. Las "
      + "correcciones son filas nuevas, nunca ediciones.",

    glossaryWaterUsageTerm: "Uso de agua",
    glossaryWaterUsageDef:
      "Lo que bebió un lote en un día — cantidad directa o delta de medidor. En el teléfono, Registrar agua abre el formulario y una fila abre sus detalles. Editable en el lugar; lote/fecha fijos.",

    glossaryFeedUsageTerm: "Uso de alimento",
    glossaryFeedUsageDef:
      "Lo que comió un lote en un día; consume lotes en orden FIFO y estima el costo a partir de ellos. En el teléfono, Registrar alimento abre el formulario y una fila abre sus detalles.",

    glossaryExpenseTerm: "Gasto",
    glossaryExpenseDef: "Dinero gastado por la granja. El total del período incluye filas aún no cargadas. En el teléfono, Agregar gasto abre el formulario y Gestionar categorías; una fila abre los detalles y acciones de auditoría.",

    glossaryAdjustmentDiscardTerm: "Ajuste / Descarte",
    glossaryAdjustmentDiscardDef:
      "Correcciones de existencias contra un lote, motivo requerido. Descarte = baja (deterioro).",

    glossaryConnectedAppTerm: "Aplicación conectada",
    glossaryConnectedAppDef:
      "Una aplicación externa, como un asistente de IA, que una persona de la granja autorizó a actuar por "
      + "ella. Solo puede hacer lo que esa persona puede hacer. El registro de auditoría nombra a la persona, "
      + "añade la aplicación en la línea de abajo y puede mostrar solo las acciones mediante aplicaciones "
      + "conectadas. Aplicaciones conectadas muestra las aplicaciones que pueden actuar como una persona: en "
      + "Cuenta las suyas y en Configuración, para el propietario, las de toda la granja. Desconectar detiene "
      + "una aplicación en su próxima solicitud, en todas las conexiones que la persona le aprobó. Cambiar o "
      + "restablecer la contraseña, o cambiar el correo o el rol de la persona, desconecta todas sus "
      + "aplicaciones. Permitir aplicaciones conectadas, en la página Aplicaciones conectadas del "
      + "propietario, las desactiva todas. Una aplicación de IA se conecta en la dirección de Cluckwork "
      + "seguida de /mcp. Sus entradas diarias quedan como borrador hasta que las envía una persona o una "
      + "aplicación con permiso para enviarlas. El uso de alimento y de agua, las compras y los gastos que "
      + "anota cuentan al instante. Nunca ve notas de texto libre ni motivos escritos.",
    glossaryRolesTerm: "Roles",
    glossaryRolesDef:
      "Admin (propietario), Gerente, Trabajador, Ventas, Solo lectura — vea \"Quién puede hacer qué\". Los "
      + "trabajadores registran; los gerentes también corrigen y administran los catálogos operativos; los "
      + "propietarios administran la Configuración de la granja, la identidad visual y los usuarios; ventas "
      + "gestiona pedidos y pagos; solo lectura únicamente visualiza.",

    glossaryFlockScopingTerm: "Alcance por lote",
    glossaryFlockScopingDef:
      "Las lecturas de un Trabajador se limitan a sus lotes asignados más las filas de la granja completa. "
      + "Propietario y Gerente no tienen restricción. Los Trabajadores sin filas de asignación, o con una "
      + "fila de granja completa, tampoco tienen restricción. El detalle de un lote no asignado devuelve 404. "
      + "Crear un lote es siempre tarea de Propietario/Gerente, sin importar el alcance.",

    glossaryLockedEntryTerm: "Bloqueada (entrada)",
    glossaryLockedEntryDef:
      "Una entrada enviada de más de 7 días — cerrada a ediciones rutinarias; el ajuste/anulación de admin "
      + "sigue funcionando, salvo si el lote está Archivado o estaba Agotado antes de la fecha de la entrada.",

    glossaryAdjustEntryTerm: "Ajustar (entrada)",
    glossaryAdjustEntryDef:
      "Corrección de admin sobre una entrada enviada. Los grados corregidos deben sumar exactamente la "
      + "cantidad vendible corregida, la misma regla que usa Enviar — un ajuste no tiene estado de borrador "
      + "para dejarlo parcialmente clasificado. Las existencias y el libro mayor de aves se concilian "
      + "automáticamente; los huevos vendidos son intocables; los valores anteriores permanecen "
      + "visibles. Se rechaza si el lote está Archivado o estaba Agotado antes de la fecha de la entrada.",

    glossaryVoidEntryTerm: "Anular (entrada)",
    glossaryVoidEntryDef:
      "Deshacer de admin de toda una entrada enviada — los lotes quedan vacíos, las muertes se revierten, "
      + "la entrada se conserva como Anulada. Se rechaza una vez que sus huevos están "
      + "vendidos, o si el lote está Archivado o estaba Agotado antes de la fecha de la entrada.",

    glossaryFarmSettingsTerm: "Configuración de la granja",
    glossaryFarmSettingsDef:
      "El nombre de la granja, la zona horaria, la configuración regional, la moneda y el sistema de "
      + "unidades, además del primer día de la semana y los formatos de fecha/hora, opcionales — elegidos "
      + "de un menú de opciones predefinidas, o escritos como una cadena de formato .NET personalizada. "
      + "Solo los propietarios abren y editan Configuración → Configuración de la granja. Todos los roles "
      + "autenticados leen los valores de formato e identidad visual en la respuesta de la cuenta de la granja.",

    glossaryCurrencyLockTerm: "Bloqueo de moneda",
    glossaryCurrencyLockDef:
      "La moneda de la granja deja de ser editable en cuanto algo registra un monto en ella: una venta, "
      + "un pago, un gasto, un producto con precio, o dinero gastado en alimento. El campo se muestra "
      + "bloqueado con el motivo. Nada de lo ya registrado se vuelve a valorar jamás.",

    glossaryFarmLogoTerm: "Logotipo de la granja",
    glossaryFarmLogoDef:
      "Su propia imagen en lugar de la marca de Cluckwork en la barra lateral, subida desde Configuración "
      + "de la granja. PNG, JPEG o WebP (2 MB por defecto), solo imágenes fijas; una marca simple o un "
      + "logotipo ancho se leen mejor a ese tamaño, mientras que una imagen detallada corresponde al banner "
      + "de la granja. Se guarda como una copia reconstruida sin los detalles de cámara y ubicación.",

    glossaryFarmBannerTerm: "Banner de la granja",
    glossaryFarmBannerDef:
      "Una segunda imagen, independiente, que se muestra a tamaño completo en una pantalla de bienvenida "
      + "justo después de iniciar sesión, una vez por sesión. Es distinta del logotipo de la granja "
      + "anterior, y una granja puede tener un logotipo, un banner, ambos, o ninguno. Mismas reglas de "
      + "imagen fija PNG/JPEG/WebP, su propio límite de tamaño más grande (5 MB por defecto), se sube desde "
      + "Configuración de la granja. El dispositivo que la muestra guarda la imagen en caché después de esa "
      + "pantalla de bienvenida, así que en una visita posterior también puede aparecer en la pantalla de "
      + "inicio de sesión antes de ingresar una contraseña, pero solo mientras el campo de código de granja "
      + "nombre esa misma granja. Escribir o elegir un código distinto lo oculta de inmediato, y un enlace "
      + "que solo nombra un código de granja nunca muestra su banner. Si un código de granja se reasigna "
      + "después a otra granja, un dispositivo que guarda en caché el banner del titular anterior puede "
      + "seguir mostrándolo brevemente, hasta que el siguiente inicio de sesión de ese dispositivo confirme "
      + "a qué granja pertenece el código ahora. Eso es una imagen obsoleta en un dispositivo que ya la "
      + "tenía, nunca una divulgación nueva.",

    glossaryFarmPaletteTerm: "Paleta de la granja",
    glossaryFarmPaletteDef:
      "El color de acento de toda la granja, elegido por un propietario en Configuración de la granja. "
      + "Independiente de la configuración de modo claro/nocturno de cada persona. La selección se muestra "
      + "en toda la aplicación del propietario hasta que se guarda o se descarta."
      + " Se recuerda por granja en cada dispositivo, por lo que puede aparecer en la pantalla de inicio "
      + "de sesión antes de que alguien inicie sesión; un dispositivo que recuerda varias granjas muestra "
      + "el predeterminado hasta iniciar sesión.",

    glossaryUiLanguageTerm: "Idioma de la interfaz",
    glossaryUiLanguageDef:
      "El idioma por usuario en que se muestra la interfaz — inglés, español o tagalo — elegido desde "
      + "Cuenta → Preferencias. El inglés es el idioma de reserva para cualquier pantalla aún no "
      + "traducida, sea cual sea el idioma que eligió. Un dispositivo descarga un idioma la primera vez "
      + "que cambia a él, así que ese primer cambio necesita conexión.",

    // #356 — appended last so it doesn't reshuffle the rows above.
    // (machine-drafted, pending native review)
    glossaryDisabledUserTerm: "Usuario deshabilitado",
    glossaryDisabledUserDef:
      "Acceso revocado, no eliminación. Un usuario deshabilitado no puede iniciar sesión, refrescar su "
      + "sesión ni obtener un step-up grant, y cada sesión que tenía abierta termina en su siguiente "
      + "solicitud. Volver a habilitarlo restaura el inicio de sesión pero no esas sesiones anteriores — "
      + "todo lo emitido antes de la deshabilitación deja de funcionar para siempre. El último "
      + "Administrador (propietario) activo de la cuenta no puede deshabilitarse, y nadie puede "
      + "deshabilitarse a sí mismo.",

    // #1277
    glossaryTwoFactorAuthTerm: "Autenticación en dos pasos",
    glossaryTwoFactorAuthDef:
      "Iniciar sesión con su contraseña y una segunda prueba de su teléfono: un código de su aplicación de "
      + "autenticación, o un código de recuperación sin el teléfono. Actívela en Cuenta › Seguridad, con "
      + "Configurar. Al activarla se cierra la sesión en sus otros dispositivos y aplicaciones conectadas."
      + " Todo propietario debe configurar una llave de acceso (cuando las llaves de acceso pueden usarse) o la autenticación en dos pasos antes de una fecha límite que muestran el Panel y la pantalla Cuenta (el aviso menciona una llave de acceso solo cuando puede usarse, y Configurar abre Cuenta › Seguridad cuando las llaves de acceso están activadas, o directamente la configuración de la aplicación cuando están desactivadas). Después, Cluckwork muestra solo la pantalla de configuración Proteger su cuenta hasta que alguna esté configurada.",
    glossaryAuthenticatorAppTerm: "Aplicación de autenticación",
    glossaryAuthenticatorAppDef:
      "La aplicación de su teléfono que muestra un código nuevo de 6 dígitos cada 30 segundos. Cluckwork aparece "
      + "en ella con el nombre de su granja y su correo.",
    glossaryAuthenticatorCodeTerm: "Código de autenticación",
    glossaryAuthenticatorCodeDef:
      "El código de 6 dígitos que su aplicación de autenticación muestra para Cluckwork. Cada uno funciona una "
      + "vez, así que después de un rechazo espere al siguiente.",
    glossaryRecoveryCodeTerm: "Código de recuperación",
    glossaryRecoveryCodeDef:
      "Uno de diez códigos que recibe una vez, al activar la autenticación en dos pasos, para cuando no puede "
      + "usar su teléfono. Cada uno funciona una vez. Cuenta › Seguridad muestra cuántos quedan, y Regenerar "
      + "reemplaza el juego.",
    glossaryTurnOffTwoFactorTerm: "Desactivar la autenticación en dos pasos",
    glossaryTurnOffTwoFactorDef:
      "Quitar su propia aplicación de autenticación, con Desactivar en Cuenta › Seguridad. Su aplicación de "
      + "autenticación y sus códigos de recuperación dejan de funcionar, se cierra la sesión en sus otros "
      + "dispositivos y aplicaciones conectadas, e inicia sesión solo con su contraseña salvo que aún tenga una "
      + "llave de acceso. Cualquier persona con una llave de acceso ve Desactivar oculto donde no se pueden usar "
      + "llaves de acceso en esta dirección web, porque la aplicación de autenticación es el único segundo factor "
      + "que funciona aquí. Mientras el requisito para propietarios está activado, un propietario sin llave de "
      + "acceso no puede desactivarla; uno que tiene una llave de acceso puede desactivarla donde pueden usarse aquí.",

    glossaryPasskeyTerm: "Llave de acceso",
    glossaryPasskeyDef:
      "Una forma de demostrar que es usted con su teléfono o computadora: comprueba su huella, su cara o su PIN, y "
      + "luego demuestra que guarda una clave creada para su cuenta. Como la aplicación de autenticación, es un "
      + "segundo factor y cumple el requisito para propietarios. Donde las llaves de acceso están activadas en esta "
      + "dirección web, una llave de acceso sola inicia su sesión con el código de granja en blanco, completa el "
      + "segundo paso después de su contraseña y confirma acciones reforzadas y cambios de contraseña. Añada hasta "
      + "cinco en Cuenta › Seguridad, o desde la sugerencia única que se muestra en este navegador tras iniciar "
      + "sesión con contraseña si no tiene llave de acceso (omitida para un propietario que ya ve el aviso del "
      + "requisito para propietarios). Una llave de acceso solo funciona en la dirección web donde se creó. Donde "
      + "las llaves de acceso están desactivadas, Cuenta › Seguridad muestra las que tiene solo con Quitar, y un "
      + "usuario que solo tiene llaves de acceso ve un aviso con el botón de confirmación deshabilitado donde no "
      + "puede usarla. Mientras el requisito para propietarios está activado, un propietario no puede quitar su "
      + "última llave de acceso si no tiene aplicación de autenticación; otro propietario aún puede quitar las "
      + "llaves de acceso de un propietario en la pantalla Usuarios, aparte de restablecer la autenticación en dos pasos.",
    glossaryResetTwoFactorTerm: "Restablecer la autenticación en dos pasos",
    glossaryResetTwoFactorDef:
      "Un propietario quita la autenticación en dos pasos de otro usuario para que pueda volver a "
      + "configurarla, por ejemplo después de perder su teléfono. Su aplicación de autenticación y sus códigos "
      + "de recuperación dejan de funcionar, y terminan todas sus sesiones y aplicaciones conectadas. Su "
      + "próximo inicio de sesión pide solo la contraseña salvo que aún tenga una llave de acceso (quitar llaves "
      + "de acceso es una acción aparte). Nadie puede restablecer la suya propia.",

    glossaryRepoNote:
      "Las definiciones completas en lenguaje de especificación viven en "
      + "<code>specs/product/GLOSSARY.md</code> del repositorio.",
  },
} as const;
