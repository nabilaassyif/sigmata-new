<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "user-profile-commons.ftl" as userProfileCommons>
<#import "register-commons.ftl" as registerCommons>
<#import "password-validation.ftl" as validator>
<#assign isInternalClient = (client?? && client.clientId == 'internalWeb')>
<@layout.registrationLayout displayMessage=!isInternalClient && messagesPerField.exists('global') displayRequiredFields=!isInternalClient; section>
<!-- template: register.ftl -->

    <#if section = "header">
        <#if isInternalClient>
            Pendaftaran Ditutup
        <#elseif messageHeader??>
            ${msg(messageHeader)}
        <#else>
            ${msg("registerTitle")}
        </#if>
    <#elseif section = "form">
        <#if isInternalClient>
            <div id="kc-internal-register-blocked" style="padding: 8px 0;">
                <p style="margin: 0 0 16px 0; color: #334155; font-size: 14px; line-height: 1.6;">
                    Portal Petugas SIGMATA — Pendaftaran akun petugas hanya dilakukan oleh administrator.
                </p>
                <div class="${properties.kcFormButtonsClass!}">
                    <a class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" href="${url.loginUrl}" style="display:block; text-align:center; text-decoration:none;">
                        ${msg("backToLogin")}
                    </a>
                </div>
            </div>
        <#else>
            <form id="kc-register-form" class="${properties.kcFormClass!}" action="${url.registrationAction}" method="post" novalidate="novalidate">
                <@userProfileCommons.userProfileFormFields; callback, attribute>
                    <#if callback = "afterField">
                    <#-- render password fields just under the username or email (if used as username) -->
                        <#if passwordRequired?? && (attribute.name == 'username' || (attribute.name == 'email' && realm.registrationEmailAsUsername))>
                            <@field.password name="password" required=true label=msg("password") autocomplete="new-password" />
                            <@field.password name="password-confirm" required=true label=msg("passwordConfirm") autocomplete="new-password" />
                        </#if>
                    </#if>
                </@userProfileCommons.userProfileFormFields>

                <@registerCommons.termsAcceptance/>

                <#if recaptchaRequired?? && (recaptchaVisible!false)>
                    <div class="form-group">
                        <div class="${properties.kcInputWrapperClass!}">
                            <div class="g-recaptcha" data-size="compact" data-sitekey="${recaptchaSiteKey}" data-action="${recaptchaAction}"></div>
                        </div>
                    </div>
                </#if>

                <#if recaptchaRequired?? && !(recaptchaVisible!false)>
                    <script>
                        function onSubmitRecaptcha(token) {
                            document.getElementById("kc-register-form").requestSubmit();
                        }
                    </script>
                    <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                        <button class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!} g-recaptcha"
                                data-sitekey="${recaptchaSiteKey}" data-callback="onSubmitRecaptcha" data-action="${recaptchaAction}" type="submit" id="kc-submit">
                            ${msg("doRegister")}
                        </button>
                    </div>
                <#else>
                    <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                        <input class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" value="${msg("doRegister")}"/>
                    </div>
                </#if>

                <div class="${properties.kcFormGroupClass!} pf-v5-c-login__main-footer-band">
                    <div id="kc-form-options" class="${properties.kcFormOptionsClass!} pf-v5-c-login__main-footer-band-item">
                        <div class="${properties.kcFormOptionsWrapperClass!}">
                            <span><a href="${url.loginUrl}">${msg("backToLogin")}</a></span>
                        </div>
                    </div>
                </div>

            </form>

            <@validator.templates/>
            <@validator.script field="password"/>
        </#if>
    </#if>
</@layout.registrationLayout>
