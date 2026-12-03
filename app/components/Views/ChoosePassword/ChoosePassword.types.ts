export interface ChoosePasswordRouteParams {
  isFromLogin?: boolean;
  oauthLoginSuccess?: boolean;
  provider?: string;
  previous_screen?: string;
  /**
   * Locked MFA rehydration forgot-password path: Create Password without
   * marketing consent, then Seedless global reset + secret fetch → wallet.
   */
  mfaForgotPassword?: boolean;
}

export interface BiometryType {
  availableBiometryType: string | null;
  currentAuthType: string;
}
