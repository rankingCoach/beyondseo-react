import React, { useEffect, useState } from "react";
import styles from "./WebmasterToolsPage.module.scss";
import { ComponentContainer, Text, TextTypes, Input, Button, ButtonTypes, ButtonSizes, InfoBox } from "vanguard";
import { seoStore } from "@stores/swagger/rankingcoach/SeoStore";
import { rcWindow } from "@stores/window.store";
import { __, sprintf } from "@wordpress/i18n";
import { useReviewSettingsSave } from "../../Review/Review";
import { WebmasterToolsPagePlaceholder } from "./WebmasterToolsPagePlaceholder";
import { ProjectDomain } from "./ProjectDomain";

const MAX_CODE_LENGTH = 100;
const VALID_CODE = /^[A-Za-z0-9_-]*$/;

/**
 * The Search Console hand-off from the rankingCoach dashboard, validated server-side (GscHandoff.php).
 * Present only when the app asked the plugin to add Google's HTML tag; the tab is the normal tab without it.
 */
export interface GscHandoff {
  code?: string;
  siteUrl?: string;
  siteUrlMatches?: boolean | null;
  alreadySaved?: boolean;
  replacesOther?: boolean;
  reason?: "new" | "replace" | "save_failed";
  returnUrl?: string;
  cancelUrl?: string;
  error?: "invalid_link" | "invalid_code";
}

type HandoffPhase = "idle" | "saving" | "saved" | "error";

const readGscHandoff = (): GscHandoff | undefined => rcWindow.rankingCoachReactData?.gscHandoff;

const hostOf = (url?: string): string => {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};

/**
 * Accepts a bare verification code or the full <meta> tag copied from the search engine
 * and returns only the content value. Mirrors the server-side sanitising.
 */
export const extractVerificationCode = (raw: string): string => {
  const value = raw.trim();
  if (value.includes("content=")) {
    const match = value.match(/content=(['"])?([^'">\s]+)(?:\1|[\s/>])/);
    if (match) {
      return match[2].trim();
    }
  }
  return value;
};

const getCodeError = (code: string): string => {
  if (code.length > MAX_CODE_LENGTH) {
    return __("The verification code is too long", "beyondseo");
  }
  if (!VALID_CODE.test(code)) {
    return __("Only letters, numbers, dashes and underscores are allowed", "beyondseo");
  }
  return "";
};

const WebmasterToolsPage: React.FC<{ reviewNotice?: React.ReactNode }> = ({ reviewNotice }) => {
  const [handoff] = useState(readGscHandoff);
  const handoffActive = !!handoff?.code && !!handoff.returnUrl;
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  // The hand-off code is prefilled even if the settings request fails
  const [googleCode, setGoogleCode] = useState(handoffActive ? handoff!.code! : "");
  const [bingCode, setBingCode] = useState("");
  /** What the server holds now; the hand-off compares the field against it */
  const [savedGoogle, setSavedGoogle] = useState("");
  const [saveError, setSaveError] = useState("");
  const [phase, setPhase] = useState<HandoffPhase>("idle");
  const { saveReviewSettings, reviewSave } = useReviewSettingsSave();

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = (await seoStore.getRankingcoachSeoSettings({}).toPromise()) as any;
        const settings = response?.response?.settings;
        if (settings) {
          const stored = settings.google_verification_code || "";
          setSavedGoogle(stored);
          if (!handoffActive) {
            setGoogleCode(stored);
          }
          setBingCode(settings.bing_verification_code || "");
        }
      } catch (error) {
      } finally {
        setIsLoading(false);
      }
    };
    loadSettings();
  }, []);

  const cleanGoogle = extractVerificationCode(googleCode);
  const cleanBing = extractVerificationCode(bingCode);
  const googleError = getCodeError(cleanGoogle);
  const bingError = getCodeError(cleanBing);
  const busy = isSaving || phase === "saving" || phase === "saved";

  const matchesHandoff = handoffActive && cleanGoogle === handoff!.code;
  const alreadySaved = handoffActive && savedGoogle === handoff!.code;
  const replacesOther = handoffActive && savedGoogle !== "" && !alreadySaved;
  const handoffHost = hostOf(handoff?.siteUrl);

  /** Saves the Google code (and the stored Bing code unchanged) without the review prompt; true when the server holds the new Google code */
  const persistDirect = async (): Promise<boolean> => {
    try {
      const response = (await seoStore
        .postRankingcoachSeoSettings({
          settings: { google_verification_code: cleanGoogle, bing_verification_code: cleanBing },
          source: "gsc_handoff",
        } as any)
        .toPromise()) as any;
      if (response?.success === true) return true;
    } catch (error) {
      // A concurrent write fails the store's compare-and-swap; the value may still be the one we sent
    }
    try {
      const check = (await seoStore.getRankingcoachSeoSettings({}).toPromise()) as any;
      const stored = check?.response?.settings;
      return (
        (stored?.google_verification_code || "") === cleanGoogle && (stored?.bing_verification_code || "") === cleanBing
      );
    } catch (error) {
      return false;
    }
  };

  const handleSave = async () => {
    if (googleError || bingError) {
      return;
    }

    setIsSaving(true);
    setSaveError("");
    try {
      let ok: boolean;
      if (handoffActive) {
        ok = await persistDirect();
      } else {
        const response = (await saveReviewSettings({
          google_verification_code: cleanGoogle,
          bing_verification_code: cleanBing,
        })) as any;
        ok = response?.success === true;
      }
      if (!ok) {
        throw new Error("save failed");
      }
      setGoogleCode(cleanGoogle);
      setBingCode(cleanBing);
      setSavedGoogle(cleanGoogle);
    } catch (error) {
      setSaveError(__("Saving failed. Please try again.", "beyondseo"));
    } finally {
      setIsSaving(false);
    }
  };

  const goToDashboard = (url?: string) => {
    window.location.assign(url || handoff?.cancelUrl || handoff?.returnUrl || "admin.php?page=rankingcoach-main");
  };

  const handleSaveAndVerify = async () => {
    if (!handoffActive || !matchesHandoff || googleError || bingError) {
      return;
    }
    if (alreadySaved) {
      goToDashboard(handoff!.returnUrl);
      return;
    }
    setPhase("saving");
    setSaveError("");
    const ok = await persistDirect();
    if (!ok) {
      setPhase("error");
      setSaveError(__("Saving failed. Please try again.", "beyondseo"));
      return;
    }
    setGoogleCode(cleanGoogle);
    setBingCode(cleanBing);
    setSavedGoogle(cleanGoogle);
    setPhase("saved");
    window.setTimeout(() => goToDashboard(handoff!.returnUrl), 1000);
  };

  const renderHandoffBox = () => {
    if (handoff?.error) {
      return (
        <InfoBox
          type="danger"
          borderRadius={8}
          testId="webmaster-gsc-invalid"
          description={__(
            "This verification link is not valid any more. Open the rankingCoach dashboard and start the Google Search Console verification again.",
            "beyondseo",
          )}
        />
      );
    }
    if (!handoffActive) {
      return null;
    }
    if (phase === "saved") {
      return (
        <InfoBox
          type="info"
          borderRadius={8}
          testId="webmaster-gsc-saved"
          description={__("Saved. Returning to your rankingCoach dashboard…", "beyondseo")}
        />
      );
    }
    if (!matchesHandoff) {
      return (
        <InfoBox
          type="warn"
          borderRadius={8}
          testId="webmaster-gsc-edited"
          title={__("Verification code from Google Search Console", "beyondseo")}
          description={__(
            "The code no longer matches the one rankingCoach sent. Google verifies only the code it issued.",
            "beyondseo",
          )}
        />
      );
    }
    if (alreadySaved) {
      return (
        <InfoBox
          type="info"
          borderRadius={8}
          testId="webmaster-gsc-already-saved"
          title={__("Verification code from Google Search Console", "beyondseo")}
          description={__(
            "This code is already saved on your site. Go back to the dashboard to let Google verify it.",
            "beyondseo",
          )}
        />
      );
    }
    if (replacesOther) {
      return (
        <InfoBox
          type="warn"
          borderRadius={8}
          testId="webmaster-gsc-replace"
          title={__("Verification code from Google Search Console", "beyondseo")}
          description={__(
            "Your site already has a different Google verification code. Saving replaces it, and Google may stop treating the old code as verified.",
            "beyondseo",
          )}
        />
      );
    }
    const intro = handoffHost
      ? sprintf(
          /* translators: %s: website host, e.g. example.com */
          __("Your rankingCoach dashboard sent the code Google issued for %s.", "beyondseo"),
          handoffHost,
        )
      : __("Your rankingCoach dashboard sent the code Google issued for your website.", "beyondseo");
    const next =
      handoff!.reason === "save_failed"
        ? __(
            "It could not be saved automatically. Save it here, then you return to the dashboard so Google can verify your site.",
            "beyondseo",
          )
        : __(
            "Save it to add Google's HTML tag to your site, then you return to the dashboard so Google can verify it.",
            "beyondseo",
          );
    return (
      <InfoBox
        type="info"
        borderRadius={8}
        testId="webmaster-gsc-handoff"
        title={__("Verification code from Google Search Console", "beyondseo")}
        description={`${intro} ${next}`}
      />
    );
  };

  return (
    <ComponentContainer>
      {isLoading ? (
        <WebmasterToolsPagePlaceholder />
      ) : (
        <>
          <Text type={TextTypes.heading3} className={styles.title}>
            {__("Webmaster Tools", "beyondseo")}
          </Text>
          <Text type={TextTypes.text} className={styles.description}>
            {__(
              "Verify your site with Google Search Console and Bing Webmaster Tools. Paste the verification code, or the whole meta tag, from the HTML tag method. We add it to your site's head section.",
              "beyondseo",
            )}
          </Text>
          <div className={styles.separator}></div>
          {!handoffActive && reviewNotice}

          <div className={styles.settingsColumn}>
            {(handoffActive || handoff?.error) && (
              <div className={styles.handoff} role="status" aria-live="polite">
                {renderHandoffBox()}
                {handoffActive && handoff!.siteUrlMatches === false && phase !== "saved" && (
                  <Text type={TextTypes.textHelp} className={styles.handoffHint}>
                    {__(
                      "This property address differs from your site address. Google verifies the address shown in the dashboard.",
                      "beyondseo",
                    )}
                  </Text>
                )}
                {phase !== "saved" && (
                  <div className={styles.handoffLinks}>
                    {handoffActive && !matchesHandoff && (
                      <button
                        type="button"
                        className={styles.linkButton}
                        disabled={busy}
                        onClick={() => setGoogleCode(handoff!.code!)}
                      >
                        {__("Restore the code from rankingCoach", "beyondseo")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.linkButton}
                      data-testid="webmaster-gsc-cancel"
                      disabled={busy}
                      onClick={() => goToDashboard(handoff?.cancelUrl)}
                    >
                      {handoff?.error
                        ? __("Open the rankingCoach dashboard", "beyondseo")
                        : __("Cancel and go back to the dashboard", "beyondseo")}
                    </button>
                  </div>
                )}
              </div>
            )}

            <Input
              value={googleCode}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setGoogleCode(event.target.value)}
              onBlur={() => setGoogleCode(extractVerificationCode(googleCode))}
              label={__("Google Search Console", "beyondseo")}
              labelType="outer"
              placeholder={__("Verification code or meta tag", "beyondseo")}
              infoText={
                googleError ||
                __(
                  "In Search Console choose the HTML tag method and copy the code (the content value of the tag).",
                  "beyondseo",
                )
              }
              className={styles.codeInput}
              disabled={busy}
            />

            {!handoffActive && (
              <Input
                value={bingCode}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) => setBingCode(event.target.value)}
                onBlur={() => setBingCode(extractVerificationCode(bingCode))}
                label={__("Bing Webmaster Tools", "beyondseo")}
                labelType="outer"
                placeholder={__("Verification code or meta tag", "beyondseo")}
                infoText={
                  bingError ||
                  __(
                    "In Bing Webmaster Tools choose the HTML Meta Tag method and copy the code (the content value of the tag).",
                    "beyondseo",
                  )
                }
                className={styles.codeInput}
                disabled={busy}
              />
            )}

            <Text type={TextTypes.text} className={styles.note}>
              {handoffActive
                ? __(
                    "Google's check runs from your rankingCoach dashboard. You will be taken there after saving.",
                    "beyondseo",
                  )
                : __("After saving, go back to the search engine and click Verify.", "beyondseo")}
            </Text>

            {saveError && (
              <div className={styles.saveError} role="alert">
                <InfoBox type="danger" borderRadius={8} testId="webmaster-save-error" description={saveError} />
              </div>
            )}

            <div className={styles.buttonContainer}>
              {!handoffActive && (
                <Button
                  size={ButtonSizes.extraLarge}
                  type={ButtonTypes.primary}
                  onClick={handleSave}
                  disabled={!!googleError || !!bingError || busy}
                  isLoading={isSaving}
                >
                  {__("Save changes", "beyondseo")}
                </Button>
              )}
              {handoffActive && (
                <Button
                  size={ButtonSizes.extraLarge}
                  type={ButtonTypes.primary}
                  testId="webmaster-gsc-verify"
                  onClick={handleSaveAndVerify}
                  disabled={!matchesHandoff || !!googleError || !!bingError || busy}
                  isLoading={phase === "saving" || phase === "saved"}
                >
                  {alreadySaved && phase === "idle"
                    ? __("Back to dashboard to verify", "beyondseo")
                    : __("Save and verify with Google", "beyondseo")}
                </Button>
              )}
            </div>
          </div>
          {!handoffActive && <ProjectDomain />}
          {!handoffActive && reviewSave}
        </>
      )}
    </ComponentContainer>
  );
};

export default WebmasterToolsPage;
