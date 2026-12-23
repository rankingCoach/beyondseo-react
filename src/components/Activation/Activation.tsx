import * as React from "react";
import { useEffect, useState } from "react";
import styles from "./Activation.module.scss";
import {
  Button,
  ButtonSizes,
  ButtonTypes,
  classNames,
  ComponentContainer,
  Icon,
  IconNames,
  IconSize,
  Input,
  CheckBox,
  Text,
  TextTypes,
  FontWeights,
  Link,
} from "vanguard";
import { __, sprintf } from "@wordpress/i18n";
import beyondSEOLogo from "@assets/beyondSEO-logo.svg";
import { useSelector } from "react-redux";
import { RootState } from "@src/main.store";
import { isValidEmail } from "@helpers/string-helpers";
import { getPrivacyPolicyUrl, getSupportUrl, getTermsUrl } from "@helpers/external-links";
import { AdminPage, getAdminPageUrl, getPluginRestUrl, getRestNonce } from "@helpers/internal-links";

interface ActivationProps {
  isPluginLoading?: boolean;
}

type ActivationView =
  | "form"
  | "error"
  | "success"
  | "recover"
  | "recoverSuccess"
  | "websiteMismatch"
  | "websiteChangeSent";

/** What the customer wants done with the project the code is already bound to. */
export type WebsiteChangeAction = "updateWebsite" | "newProject";

export const Activation: React.FC<ActivationProps> = ({ isPluginLoading }) => {
  // REST routes and admin pages come from the central internal-links helper (PHP-localized,
  // plain WordPress defaults as fallback), so no URL is built in this component.
  const ACTIVATE_URL = getPluginRestUrl("account/activate");
  const RECOVER_URL = getPluginRestUrl("account/recoverActivationCode");
  const WEBSITE_CHANGE_URL = getPluginRestUrl("account/requestWebsiteChange");
  const ONBOARDING_URL = getAdminPageUrl(AdminPage.Onboarding, { skipWelcomeScreen: 1 });
  const REGISTRATION_URL = getAdminPageUrl(AdminPage.Registration);
  // Partner-aware support link (IONOS desk for IONOS installs, rankingCoach otherwise), resolved server-side
  // and read through the central external-links helper (falls back to rankingCoach support).
  const SUPPORT_URL: string = getSupportUrl();

  const [view, setView] = useState<ActivationView>("form");
  const [activationCode, setActivationCode] = useState("");
  const [commOptIn, setCommOptIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [errorDetails, setErrorDetails] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [codeError, setCodeError] = useState("");
  const { plugin } = useSelector((state: RootState) => state.app);
  const adminEmail = plugin?.pluginData?.website?.settings?.adminEmail || "";
  const homeUrl = plugin?.pluginData?.website?.settings?.homeUrl || window.location.origin;
  const [recoverEmail, setRecoverEmail] = useState(adminEmail);
  const [recoverEmailError, setRecoverEmailError] = useState("");
  const [isRecovering, setIsRecovering] = useState(false);
  const [previousView, setPreviousView] = useState<"form" | "recover" | "websiteMismatch">("form");
  const [linkedWebsite, setLinkedWebsite] = useState("");
  // The address rankingCoach knows this website by; the plugin reports it and the project would move to it
  const [targetWebsite, setTargetWebsite] = useState(homeUrl);
  // Unix time of a confirmation email already sent for this code, while its link is still valid
  const [earlierRequestAt, setEarlierRequestAt] = useState<number | null>(null);
  const [websiteChangeAction, setWebsiteChangeAction] = useState<WebsiteChangeAction | null>(null);
  const [isRequestingWebsiteChange, setIsRequestingWebsiteChange] = useState(false);

  useEffect(() => {
    if (view !== "success") return;
    const timer = setTimeout(() => {
      window.location.href = ONBOARDING_URL;
    }, 5000);
    return () => clearTimeout(timer);
  }, [view]);

  const handleSubmit = async () => {
    if (!commOptIn || isLoading) return;
    if (activationCode.trim() === "") {
      setCodeError(__("Activation code is required.", "beyondseo"));
      return;
    }
    setCodeError("");
    setIsLoading(true);
    try {
      const res = await fetch(ACTIVATE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-WP-Nonce": getRestNonce(),
        },
        body: JSON.stringify({ activationCode: activationCode.trim(), commOptIn }),
      });
      const data = await res.json();
      if (data.success === true) {
        setView("success");
      } else if (data.code === "website_mismatch") {
        setLinkedWebsite(typeof data.linkedWebsite === "string" ? data.linkedWebsite : "");
        setTargetWebsite(typeof data.website === "string" && data.website !== "" ? data.website : homeUrl);
        setEarlierRequestAt(typeof data.pendingRequest?.time === "number" ? data.pendingRequest.time : null);
        setWebsiteChangeAction(null);
        setView("websiteMismatch");
      } else {
        setErrorMessage(data.message || __("Activation failed.", "beyondseo"));
        setErrorDetails(typeof data.details === "string" ? data.details : "");
        setPreviousView("form");
        setView("error");
      }
    } catch (e) {
      setErrorMessage(__("An unexpected error occurred.", "beyondseo"));
      setErrorDetails("");
      setPreviousView("form");
      setView("error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecoverSubmit = async () => {
    if (isRecovering) return;
    const email = recoverEmail.trim();
    if (!isValidEmail(email)) {
      setRecoverEmailError(__("Please enter a valid email address.", "beyondseo"));
      return;
    }
    setRecoverEmailError("");
    setIsRecovering(true);
    try {
      const res = await fetch(RECOVER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-WP-Nonce": getRestNonce(),
        },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (data.success === true) {
        setView("recoverSuccess");
      } else {
        setErrorMessage(
          data.message || __("We could not send a recovery email. Please contact customer support.", "beyondseo"),
        );
        setErrorDetails("");
        setPreviousView("recover");
        setView("error");
      }
    } catch (e) {
      setErrorMessage(__("We could not send a recovery email. Please contact customer support.", "beyondseo"));
      setErrorDetails("");
      setPreviousView("recover");
      setView("error");
    } finally {
      setIsRecovering(false);
    }
  };

  const handleWebsiteChangeSubmit = async () => {
    if (isRequestingWebsiteChange || !websiteChangeAction) return;
    setIsRequestingWebsiteChange(true);
    try {
      const res = await fetch(WEBSITE_CHANGE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-WP-Nonce": getRestNonce(),
        },
        body: JSON.stringify({ activationCode: activationCode.trim(), action: websiteChangeAction }),
      });
      const data = await res.json();
      if (data.success === true) {
        setView("websiteChangeSent");
      } else {
        setErrorMessage(
          data.message ||
            __("The request could not be sent. Please try again later or contact customer support.", "beyondseo"),
        );
        setErrorDetails(typeof data.details === "string" ? data.details : "");
        setPreviousView("websiteMismatch");
        setView("error");
      }
    } catch (e) {
      setErrorMessage(
        __("The request could not be sent. Please try again later or contact customer support.", "beyondseo"),
      );
      setErrorDetails("");
      setPreviousView("websiteMismatch");
      setView("error");
    } finally {
      setIsRequestingWebsiteChange(false);
    }
  };

  const websiteChangeOptions: { action: WebsiteChangeAction; icon: IconNames; title: string; description: string }[] = [
    {
      action: "updateWebsite",
      icon: IconNames.refresh,
      title: __("Keep my project, update its address", "beyondseo"),
      description: sprintf(
        /* translators: %s: website address */
        __(
          "Same website, new address — for example a temporary domain that went live. The project, its settings and your subscription are kept, and the project moves to %s.",
          "beyondseo",
        ),
        targetWebsite,
      ),
    },
    {
      action: "newProject",
      icon: IconNames.add,
      title: __("Start a new project for this website", "beyondseo"),
      description: sprintf(
        /* translators: %s: website address */
        __(
          "This is a different website. The plugin is disconnected from the current project and onboarding starts from scratch for %s. The old project is deactivated and later removed, unless another subscription still uses it.",
          "beyondseo",
        ),
        targetWebsite,
      ),
    },
  ];

  const renderWebsiteChangeOption = (option: (typeof websiteChangeOptions)[number]) => {
    const selected = websiteChangeAction === option.action;
    const select = () => {
      if (!isRequestingWebsiteChange) setWebsiteChangeAction(option.action);
    };
    return (
      <div
        key={option.action}
        role="radio"
        aria-checked={selected}
        tabIndex={0}
        className={classNames(styles.optionCard, selected ? styles.optionCardSelected : undefined)}
        onClick={select}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            select();
          }
        }}
      >
        <span className={styles.optionIcon} aria-hidden="true">
          <Icon type={IconSize.medium}>{option.icon}</Icon>
        </span>
        <span className={styles.optionBody}>
          <Text type={TextTypes.textIntro} fontWeight={FontWeights.medium} className={styles.optionTitle}>
            {option.title}
          </Text>
          <Text type={TextTypes.textHelp} className={styles.optionDescription}>
            {option.description}
          </Text>
        </span>
        <span className={styles.optionRadio} aria-hidden="true" />
      </div>
    );
  };

  return (
    <ComponentContainer className={styles.activationContainer}>
      <div className={styles.headerSection}>
        <div className={styles.logo}>
          <img src={beyondSEOLogo} alt="BeyondSEO" />
        </div>
      </div>

      <div className={styles.topDivider} />

      <div className={styles.activationContent}>
        {view === "form" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("Enter your activation code", "beyondseo")}
            </Text>

            <Text type={TextTypes.text} className={styles.authDescription}>
              {__("Enter the activation code provided by your provider.", "beyondseo")}
            </Text>

            <Input
              label={__("Activation Code", "beyondseo")}
              required={true}
              value={activationCode}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setActivationCode(e.target.value)}
              placeholder={__("Enter your activation code", "beyondseo")}
              type="text"
              className={styles.activationInput}
            />
            {codeError && (
              <Text type={TextTypes.text} className={styles.codeError}>
                {codeError}
              </Text>
            )}
            <div className={styles.recoverHint}>
              {/* Split so only the trailing word is the link; Text stringifies nested components, so Link must stay a sibling. */}
              <Text type={TextTypes.textHelp} display="inline">
                {__("Check your email for your activation code. Didn’t receive it? Recover it", "beyondseo")}
              </Text>{" "}
              <Link
                display="inline"
                onClick={() => {
                  setRecoverEmailError("");
                  setView("recover");
                }}
              >
                {__("here", "beyondseo")}
              </Link>
            </div>

            <div className={styles.termsContainer}>
              <CheckBox
                checked={commOptIn}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCommOptIn(e.target.checked)}
                label={
                  <span>
                    {__(
                      "I agree that the BeyondSEO plugin may create/authenticate my account and communicate with rankingCoach servers to provide its services. I have read and accept the ",
                      "beyondseo",
                    )}
                    <Link href={getPrivacyPolicyUrl()} target="_blank" rel="noopener noreferrer">
                      {__("Privacy Policy", "beyondseo")}
                    </Link>
                    {__(" and the ", "beyondseo")}
                    <Link href={getTermsUrl()} target="_blank" rel="noopener noreferrer">
                      {__("Terms and Conditions", "beyondseo")}
                    </Link>
                    .
                  </span>
                }
              />
            </div>
          </>
        )}

        {view === "error" && (
          <>
            <div className={styles.errorIcon}>!</div>
            <Text type={TextTypes.text} className={styles.authDescription}>
              {errorMessage}
            </Text>
            {errorDetails && (
              <Text type={TextTypes.text} className={styles.errorDetails}>
                {sprintf(__("Details: %s", "beyondseo"), errorDetails)}
              </Text>
            )}
            <Link href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
              {__("Contact support", "beyondseo")}
            </Link>
          </>
        )}

        {view === "success" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("Activation done", "beyondseo")}
            </Text>
            <Text type={TextTypes.text} className={styles.authDescription}>
              {__("You will be automatically redirected in 5 seconds...", "beyondseo")}
            </Text>
          </>
        )}

        {view === "recover" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("Recover your activation code", "beyondseo")}
            </Text>

            <Text type={TextTypes.text} className={styles.authDescription}>
              {__(
                "Enter the email address your rankingCoach subscription is registered with. We will send your activation code to that address.",
                "beyondseo",
              )}
            </Text>

            <Input
              label={__("Email", "beyondseo")}
              required={true}
              value={recoverEmail}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRecoverEmail(e.target.value)}
              type="email"
              className={styles.activationInput}
            />
            {recoverEmailError && (
              <Text type={TextTypes.text} className={styles.codeError}>
                {recoverEmailError}
              </Text>
            )}
          </>
        )}

        {view === "recoverSuccess" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("Check your inbox", "beyondseo")}
            </Text>
            <Text type={TextTypes.text} className={styles.authDescription}>
              {sprintf(
                __("We have sent your activation code to %s. Enter it below once it arrives.", "beyondseo"),
                recoverEmail.trim(),
              )}
            </Text>
          </>
        )}

        {view === "websiteMismatch" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("This activation code is linked to another website", "beyondseo")}
            </Text>
            <Text type={TextTypes.text} className={styles.authDescription}>
              {linkedWebsite
                ? sprintf(
                    /* translators: %s: website address */
                    __(
                      "The code is already in use by the project for %s. Choose what should happen with that project. We then send a confirmation email to the email address of your account: nothing changes until you confirm it there.",
                      "beyondseo",
                    ),
                    linkedWebsite,
                  )
                : __(
                    "The code is already in use by a project with a different website address. Choose what should happen with that project. We then send a confirmation email to the email address of your account: nothing changes until you confirm it there.",
                    "beyondseo",
                  )}
            </Text>
            {earlierRequestAt !== null && (
              <Text type={TextTypes.textHelp} className={styles.earlierRequest}>
                {sprintf(
                  /* translators: %s: date and time the email was sent */
                  __(
                    "A confirmation email was already sent on %s. Confirm it from your inbox, then enter the activation code again. A new request makes the link in that email invalid.",
                    "beyondseo",
                  ),
                  new Date(earlierRequestAt * 1000).toLocaleString(),
                )}
              </Text>
            )}
            <div
              className={styles.optionCards}
              role="radiogroup"
              aria-label={__("What happened to the linked website?", "beyondseo")}
            >
              {websiteChangeOptions.map(renderWebsiteChangeOption)}
            </div>
          </>
        )}

        {view === "websiteChangeSent" && (
          <>
            <Text type={TextTypes.heading1} fontWeight={FontWeights.bold} className={styles.authTitle}>
              {__("Check your inbox", "beyondseo")}
            </Text>
            <Text type={TextTypes.text} className={styles.authDescription}>
              {websiteChangeAction === "newProject"
                ? __(
                    "We sent a confirmation email to the email address of your account. Open it and confirm within 24 hours that the plugin starts a new project. Then enter the same activation code here again to set up this website.",
                    "beyondseo",
                  )
                : __(
                    "We sent a confirmation email to the email address of your account. Open it and confirm the new website address within 24 hours. Then enter the same activation code here again to continue with your existing project.",
                    "beyondseo",
                  )}
            </Text>
          </>
        )}
      </div>

      <div className={styles.bottomDivider} />

      <div className={styles.footerSection}>
        {view === "form" && (
          <>
            <Button
              type={ButtonTypes.secondary}
              size={ButtonSizes.extraLarge}
              iconLeft={IconNames.arrowLeft}
              onClick={() => {
                window.location.href = REGISTRATION_URL;
              }}
              className={styles.backButton}
              disabled={isLoading}
            >
              {__("Back", "beyondseo")}
            </Button>
            <Button
              type={ButtonTypes.primary}
              size={ButtonSizes.extraLarge}
              onClick={handleSubmit}
              disabled={!commOptIn || isLoading}
              isLoading={isLoading}
              aria-busy={isLoading}
            >
              {__("Activate", "beyondseo")}
            </Button>
          </>
        )}

        {view === "error" && (
          <Button
            type={ButtonTypes.secondary}
            size={ButtonSizes.extraLarge}
            iconLeft={IconNames.arrowLeft}
            onClick={() => setView(previousView)}
            className={styles.backButton}
          >
            {__("Back", "beyondseo")}
          </Button>
        )}

        {view === "success" && (
          <Button
            type={ButtonTypes.primary}
            size={ButtonSizes.extraLarge}
            onClick={() => {
              window.location.href = ONBOARDING_URL;
            }}
          >
            {__("Continue onboarding", "beyondseo")}
          </Button>
        )}

        {view === "recover" && (
          <>
            <Button
              type={ButtonTypes.secondary}
              size={ButtonSizes.extraLarge}
              iconLeft={IconNames.arrowLeft}
              onClick={() => setView("form")}
              className={styles.backButton}
              disabled={isRecovering}
            >
              {__("Back", "beyondseo")}
            </Button>
            <Button
              type={ButtonTypes.primary}
              size={ButtonSizes.extraLarge}
              onClick={handleRecoverSubmit}
              disabled={isRecovering || recoverEmail.trim() === ""}
              isLoading={isRecovering}
              aria-busy={isRecovering}
            >
              {__("Send recovery email", "beyondseo")}
            </Button>
          </>
        )}

        {view === "recoverSuccess" && (
          <Button type={ButtonTypes.primary} size={ButtonSizes.extraLarge} onClick={() => setView("form")}>
            {__("Enter activation code", "beyondseo")}
          </Button>
        )}

        {view === "websiteMismatch" && (
          <>
            <Button
              type={ButtonTypes.secondary}
              size={ButtonSizes.extraLarge}
              iconLeft={IconNames.arrowLeft}
              onClick={() => setView("form")}
              className={styles.backButton}
              disabled={isRequestingWebsiteChange}
            >
              {__("Back", "beyondseo")}
            </Button>
            <Button
              type={ButtonTypes.primary}
              size={ButtonSizes.extraLarge}
              iconLeft={IconNames.mail}
              onClick={handleWebsiteChangeSubmit}
              disabled={!websiteChangeAction || isRequestingWebsiteChange}
              isLoading={isRequestingWebsiteChange}
              aria-busy={isRequestingWebsiteChange}
            >
              {__("Send confirmation email", "beyondseo")}
            </Button>
          </>
        )}

        {view === "websiteChangeSent" && (
          <Button type={ButtonTypes.primary} size={ButtonSizes.extraLarge} onClick={() => setView("form")}>
            {__("Enter activation code", "beyondseo")}
          </Button>
        )}
      </div>
    </ComponentContainer>
  );
};
