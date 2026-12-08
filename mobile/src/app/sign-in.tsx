import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { claimRememberedOrders } from "@/lib/orders";
import { useSession } from "@/lib/session";
import { colors, radius, space, type } from "@/lib/theme";

/** Same rule as checkout and the server: 07…/01…, +254…/254…, or 9 digits. */
const KENYAN_PHONE = /^(?:\+?254|0)?(?:7|1)\d{8}$/;
const cleanPhone = (v: string) => v.replace(/[\s()\-.]/g, "");

type Step = { kind: "phone" } | { kind: "code"; isNew: boolean; devCode?: string };

/**
 * Sign in or create an account with a phone number and a texted code. New
 * numbers also give a name. Afterwards, guest orders placed on this phone
 * with the same number move into the account.
 */
export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const { requestCode, verifyCode } = useSession();

  const [step, setStep] = useState<Step>({ kind: "phone" });
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  async function sendCode() {
    const value = cleanPhone(phone);
    if (!KENYAN_PHONE.test(value)) {
      setError("Use a Kenyan number, e.g. 07XX XXX XXX or +254 7XX….");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await requestCode(value);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setStep({ kind: "code", isNew: result.isNew, devCode: result.devCode });
    setCode("");
    setResendIn(result.resendAfterSeconds);
    setTimeout(() => codeRef.current?.focus(), 300);
  }

  async function confirm() {
    if (step.kind !== "code") return;
    if (step.isNew && name.trim().length < 2) return setError("Enter your full name.");
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code from the text.");
    setBusy(true);
    setError(null);
    const result = await verifyCode({ phone: cleanPhone(phone), code, name: step.isNew ? name.trim() : undefined });
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    await claimRememberedOrders();
    setBusy(false);
    close();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.surface2 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable onPress={close} hitSlop={10} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={24} color={colors.ink} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xl }]} keyboardShouldPersistTaps="handled">
        <View style={styles.icon}>
          <Ionicons name={step.kind === "phone" ? "call" : "chatbubble-ellipses"} size={26} color={colors.brand} />
        </View>

        {step.kind === "phone" ? (
          <>
            <Text style={type.title}>Sign in with your phone</Text>
            <Text style={[type.small, styles.lead]}>
              We&apos;ll text you a code. No password needed. New here? The same steps create your account.
            </Text>
            <Text style={styles.label}>Phone number</Text>
            <TextInput
              value={phone}
              onChangeText={(v) => {
                setPhone(v);
                setError(null);
              }}
              placeholder="07XX XXX XXX"
              placeholderTextColor={colors.muted}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              autoFocus
              style={[styles.input, error ? styles.inputError : null]}
              onSubmitEditing={sendCode}
              returnKeyType="send"
              accessibilityLabel="Phone number"
            />
          </>
        ) : (
          <>
            <Text style={type.title}>{step.isNew ? "Create your account" : "Welcome back"}</Text>
            <Text style={[type.small, styles.lead]}>
              Enter the 6-digit code we sent to <Text style={styles.strong}>{phone.trim()}</Text>.{" "}
              <Text style={styles.link} onPress={() => setStep({ kind: "phone" })}>
                Change number
              </Text>
            </Text>

            {step.devCode && (
              <View style={styles.devNote}>
                <Ionicons name="construct" size={16} color={colors.warning} />
                <Text style={[type.small, { color: colors.warning, flex: 1 }]}>
                  Test server: no text is sent. Your code is <Text style={styles.strong}>{step.devCode}</Text>.
                </Text>
              </View>
            )}

            {step.isNew && (
              <>
                <Text style={styles.label}>Your name</Text>
                <TextInput
                  value={name}
                  onChangeText={(v) => {
                    setName(v);
                    setError(null);
                  }}
                  placeholder="e.g. Wanjiru Kamau"
                  placeholderTextColor={colors.muted}
                  autoComplete="name"
                  textContentType="name"
                  autoCapitalize="words"
                  style={[styles.input, { marginBottom: space.lg }]}
                  accessibilityLabel="Your name"
                />
              </>
            )}

            <Text style={styles.label}>Code</Text>
            <TextInput
              ref={codeRef}
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              placeholder="••••••"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              maxLength={6}
              style={[styles.input, styles.codeInput, error ? styles.inputError : null]}
              onSubmitEditing={confirm}
              accessibilityLabel="Code from the text message"
            />
            <Pressable onPress={sendCode} disabled={resendIn > 0 || busy} style={styles.resend} accessibilityRole="button">
              <Text style={[type.small, resendIn > 0 ? null : styles.link]}>
                {resendIn > 0 ? `Send a new code in ${resendIn}s` : "Send a new code"}
              </Text>
            </Pressable>
          </>
        )}

        {error && (
          <View style={styles.errorBanner} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={[type.small, { color: colors.danger, flex: 1 }]}>{error}</Text>
          </View>
        )}

        <Pressable
          onPress={step.kind === "phone" ? sendCode : confirm}
          disabled={busy}
          style={[styles.button, busy && { opacity: 0.7 }]}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{step.kind === "phone" ? "Send code" : step.isNew ? "Create account" : "Sign in"}</Text>
          )}
        </Pressable>

        <Text style={[type.small, styles.footnote]}>
          Your account keeps your orders on any phone and fills in checkout for you. You can still order without one.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space.sm },
  headerButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: space.xl, paddingTop: space.md },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.lg,
  },
  lead: { marginTop: space.sm, marginBottom: space.xl, fontSize: 15, lineHeight: 21 },
  strong: { fontWeight: "800", color: colors.ink },
  link: { color: colors.brand, fontWeight: "700" },
  label: { fontSize: 13, fontWeight: "700", color: colors.ink, marginBottom: 6 },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 17,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.danger },
  codeInput: { fontSize: 24, letterSpacing: 8, fontWeight: "800", textAlign: "center" },
  resend: { alignSelf: "flex-start", paddingVertical: space.md },
  devNote: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "center",
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
    marginBottom: space.lg,
  },
  errorBanner: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "flex-start",
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    marginTop: space.lg,
  },
  button: {
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.xl,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  footnote: { textAlign: "center", marginTop: space.lg, lineHeight: 19 },
});
