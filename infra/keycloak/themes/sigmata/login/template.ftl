<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<#assign isInternalPortal = (realm?? && realm.name == 'sigmata-internal') || (client?? && client.clientId == 'internalWeb')>
<!DOCTYPE html>
<html class="sig-kc ${isInternalPortal?then('sig-kc--internal', 'sig-kc--citizen')} ${properties.kcHtmlClass!}" lang="${lang!'id'}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <#if properties.meta?has_content>
    <#list properties.meta?split(' ') as meta>
      <meta name="${meta?split('==')[0]}" content="${meta?split('==')[1]}"/>
    </#list>
  </#if>
  <title>${msg("loginTitle",(realm.displayName!''))}</title>
  <link rel="icon" type="image/png" href="${url.resourcesPath}/img/sigmata-logo.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" />

  <#if properties.stylesCommon?has_content>
    <#list properties.stylesCommon?split(' ') as style>
      <link href="${url.resourcesCommonPath}/${style}" rel="stylesheet" />
    </#list>
  </#if>
  <#if properties.styles?has_content>
    <#list properties.styles?split(' ') as style>
      <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
    </#list>
  </#if>
  <#if properties.scripts?has_content>
    <#list properties.scripts?split(' ') as script>
      <script src="${url.resourcesPath}/${script}" type="module"></script>
    </#list>
  </#if>
  <#if scripts??>
    <#list scripts as script>
      <script src="${script}" type="text/javascript"></script>
    </#list>
  </#if>
  <script type="module" src="${url.resourcesPath}/js/passwordVisibility.js"></script>
</head>

<body class="sig-kc-body ${bodyClass}">
  <div class="sig-kc-shell">
    <header class="sig-kc-brand">
      <div class="sig-kc-brand__mark">
        <img
          src="${url.resourcesPath}/img/sigmata-logo.png"
          alt=""
          aria-hidden="true"
          width="36"
          height="36"
          class="sig-kc-brand__logo"
        />
        <span class="sig-kc-brand__text">
          <strong>SIGMATA</strong>
          <#if isInternalPortal>
            <span class="sig-kc-brand__badge">
              <span class="sig-kc-brand__dot" aria-hidden="true"></span>
              <span>Portal Petugas</span>
            </span>
          <#else>
            <span class="sig-kc-brand__sub">Layanan Aduan Publik</span>
          </#if>
        </span>
      </div>
    </header>

    <main class="sig-kc-main">
      <section class="sig-kc-card" aria-labelledby="kc-page-title">
        <div class="sig-kc-card__header">
          <h1 id="kc-page-title" class="sig-kc-title"><#nested "header"></h1>
          <#if isInternalPortal>
            <p class="sig-kc-subtitle">Akses khusus Operator, OPD, Kasi, dan Administrator.</p>
          </#if>
          <#if displayRequiredFields>
            <p class="sig-kc-required-note"><span class="required" aria-hidden="true">*</span> ${msg("requiredFields")}</p>
          </#if>
        </div>

        <div class="sig-kc-card__body">
          <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
            <div id="kc-username" class="sig-kc-attempted-user">
              <span id="kc-attempted-username" class="sig-kc-attempted-user__name">${auth.attemptedUsername}</span>
              <a id="reset-login" class="sig-kc-attempted-user__reset" href="${url.loginRestartFlowUrl}" aria-label="${msg('restartLoginTooltip')}">
                ${msg("restartLoginTooltip")!'Ganti akun'}
              </a>
            </div>
          </#if>

          <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
            <div
              class="sig-kc-alert sig-kc-alert--${message.type}"
              <#if message.type = 'error'>role="alert"</#if>
            >
              <span class="sig-kc-alert__icon" aria-hidden="true">
                <#if message.type = 'success'>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
                <#elseif message.type = 'warning'>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                <#elseif message.type = 'error'>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>
                <#else>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
                </#if>
              </span>
              <span class="sig-kc-alert__text">${kcSanitize(message.summary)?no_esc}</span>
            </div>
          </#if>

          <#nested "form">

          <#if auth?has_content && auth.showTryAnotherWayLink()>
            <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post">
              <div class="sig-kc-try-another">
                <input type="hidden" name="tryAnotherWay" value="on" />
                <a href="#" id="try-another-way" onclick="document.forms['kc-select-try-another-way-form'].submit();return false;">
                  ${msg("doTryAnotherWay")!'Coba metode masuk lain'}
                </a>
              </div>
            </form>
          </#if>

          <#nested "socialProviders">
        </div>

        <#if displayInfo>
          <div id="kc-info" class="sig-kc-card__footer">
            <div id="kc-info-wrapper" class="sig-kc-card__footer-inner">
              <#nested "info">
            </div>
          </div>
        </#if>
      </section>
    </main>

    <footer class="sig-kc-footer">
      <#if isInternalPortal>
        <span>SIGMATA-LAKSA · Konsol Operasional Pemerintah Daerah</span>
      <#else>
        <span>SIGMATA-LAKSA · Layanan Aspirasi &amp; Aduan Publik</span>
      </#if>
    </footer>
  </div>
</body>
</html>
</#macro>
