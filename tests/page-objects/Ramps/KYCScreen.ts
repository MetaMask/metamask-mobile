import { EnterEmailSelectorsIDs } from '../../../app/components/UI/Ramp/Views/NativeFlow/EnterEmail.testIds';
import { OtpCodeSelectorsIDs } from '../../../app/components/UI/Ramp/Views/NativeFlow/OtpCode.testIds';
import { VerifyIdentitySelectorsIDs } from '../../../app/components/UI/Ramp/Views/NativeFlow/VerifyIdentity.testIds';
import { BASIC_INFO_TEST_IDS } from '../../../app/components/UI/Ramp/Views/NativeFlow/BasicInfo.testIds';
import { ENTER_ADDRESS_TEST_IDS } from '../../../app/components/UI/Ramp/Views/NativeFlow/EnterAddress.testIds';
import enContent from '../../../locales/languages/en.json';
import {
  Assertions,
  Gestures,
  Matchers,
  PlatformDetector,
  Utilities,
  type AppiumElement,
} from '../../framework';

const ADDITIONAL_VERIFICATION_TITLE =
  enContent.deposit.additional_verification.title;

export interface KycBasicInfo {
  firstName: string;
  lastName: string;
  /** Local digits only; the dialing prefix comes from the selected region. */
  mobileNumberLocal: string;
  dateOfBirth: { day: number; month: number; year: number };
}

export interface KycAddress {
  addressLine1: string;
  city: string;
  postalCode: string;
}

const IOS_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const EMAIL_INPUT_IOS_XPATH = `//*[@name='${EnterEmailSelectorsIDs.EMAIL_INPUT}' or contains(@name,'${EnterEmailSelectorsIDs.EMAIL_INPUT}') or contains(@label,'name@domain.com') or contains(@name,'name@domain.com') or contains(@value,'name@domain.com')]`;
const SEND_EMAIL_IOS_XPATH = `//*[@name='${EnterEmailSelectorsIDs.SEND_EMAIL_BUTTON}' or @label='Send email' or @name='Send email']`;

class KYCScreen {
  get verifyIdentityContinueButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(VerifyIdentitySelectorsIDs.CONTINUE_BUTTON);
  }

  get emailInput(): Promise<AppiumElement> {
    if (PlatformDetector.isIOS()) {
      return Matchers.getElementByNativeXPath(EMAIL_INPUT_IOS_XPATH);
    }
    return Matchers.getElementByID(EnterEmailSelectorsIDs.EMAIL_INPUT);
  }

  get sendEmailButton(): Promise<AppiumElement> {
    if (PlatformDetector.isIOS()) {
      return Matchers.getElementByNativeXPath(SEND_EMAIL_IOS_XPATH);
    }
    return Matchers.getElementByID(EnterEmailSelectorsIDs.SEND_EMAIL_BUTTON);
  }

  get otpScreen(): Promise<AppiumElement> {
    return Matchers.getElementByID(OtpCodeSelectorsIDs.OTP_CODE_SCREEN);
  }

  get otpCodeInput(): Promise<AppiumElement> {
    return Matchers.getElementByID(OtpCodeSelectorsIDs.OTP_CODE_INPUT);
  }

  async enterOtpCode(code: string): Promise<void> {
    if (PlatformDetector.isIOS()) {
      // RN 0.85 Fabric no longer exposes CodeField's hidden internal
      // TextInput (opacity 0.015, which carries the testID) in the XCUITest
      // tree, so the input is unfindable by name. The field auto-focuses
      // with the number pad up — type by tapping keyboard keys instead.
      await Assertions.expectElementToBeVisible(this.otpScreen, {
        timeout: 15000,
        description: 'OTP code screen should be visible',
      });
      await Gestures.typeViaIosKeyboard(code, { numberPad: true });
      return;
    }

    await Assertions.expectElementToBeVisible(this.otpCodeInput, {
      timeout: 15000,
      description: 'OTP code input should be visible',
    });
    await Gestures.typeText(this.otpCodeInput, code, {
      checkVisibility: false,
      elemDescription: 'OTP code input in Verify your identity View',
      hideKeyboard: true,
    });
  }

  async tapVerifyIdentityContinueButton(): Promise<void> {
    await Utilities.waitForElementToBeEnabled(
      this.verifyIdentityContinueButton,
    );

    await Gestures.waitAndTap(this.verifyIdentityContinueButton, {
      elemDescription: 'Verify Identity continue button',
    });
  }

  async enterEmail(email: string): Promise<void> {
    await Assertions.expectElementToBeVisible(this.emailInput, {
      timeout: 15000,
      description: 'Email input should be visible',
    });

    if (PlatformDetector.isAndroid()) {
      // Android RN TextField often ignores ENTER / onSubmitEditing.
      await Gestures.typeText(this.emailInput, email, {
        hideKeyboard: true,
        elemDescription: 'Email input',
      });
      await Gestures.waitAndTap(this.sendEmailButton, {
        elemDescription: 'Send email button after entering email',
      });
      return;
    }

    // iOS: Done fires onSubmitEditing (returnKeyType=done).
    // Use tapKeyboardReturnKey (not tapIosKeyboardKey) — iOS return keys are
    // often named "Done:" and need keyboard-scoped locator fallbacks.
    await Gestures.typeText(this.emailInput, email, {
      hideKeyboard: false,
      elemDescription: 'Email input',
    });
    await Gestures.tapKeyboardReturnKey('Done');
  }

  async tapSendEmail(): Promise<void> {
    await Gestures.waitAndTap(this.sendEmailButton, {
      elemDescription: 'Send email button',
    });
  }

  get firstNameInput(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      BASIC_INFO_TEST_IDS.FIRST_NAME_INPUT,
    );
  }

  get lastNameInput(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      BASIC_INFO_TEST_IDS.LAST_NAME_INPUT,
    );
  }

  get phoneInput(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      BASIC_INFO_TEST_IDS.PHONE_INPUT,
    );
  }

  get dateOfBirthInput(): Promise<AppiumElement> {
    return Matchers.getElementByID(BASIC_INFO_TEST_IDS.DATE_OF_BIRTH_INPUT);
  }

  get basicInfoContinueButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BASIC_INFO_TEST_IDS.CONTINUE_BUTTON);
  }

  get addressLine1Input(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      ENTER_ADDRESS_TEST_IDS.ADDRESS_LINE_1_INPUT,
    );
  }

  get cityInput(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      ENTER_ADDRESS_TEST_IDS.CITY_INPUT,
    );
  }

  get postalCodeInput(): Promise<AppiumElement> {
    return Matchers.getEditTextWithAncestorTestId(
      ENTER_ADDRESS_TEST_IDS.POSTAL_CODE_INPUT,
    );
  }

  get addressContinueButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(ENTER_ADDRESS_TEST_IDS.CONTINUE_BUTTON);
  }

  get additionalVerificationTitle(): Promise<AppiumElement> {
    return Matchers.getElementByText(ADDITIONAL_VERIFICATION_TITLE);
  }

  /**
   * Selects a date in the DepositDateField picker. iOS uses the spinner wheels
   * in the modal (then Done); Android uses the Material calendar dialog's year
   * list (then OK) and keeps the default 1 January.
   */
  private async pickDateOfBirth({
    day,
    month,
    year,
  }: KycBasicInfo['dateOfBirth']): Promise<void> {
    await Gestures.waitAndTap(this.dateOfBirthInput, {
      elemDescription: 'Date of birth field',
    });

    if (PlatformDetector.isIOS()) {
      const wheels = [
        { index: 1, value: IOS_MONTHS[month - 1] },
        { index: 2, value: String(day) },
        { index: 3, value: String(year) },
      ];
      for (const wheel of wheels) {
        const pickerWheel = Matchers.getElementByNativeXPath(
          `(//XCUIElementTypePickerWheel)[${wheel.index}]`,
        );
        await Assertions.expectElementToBeVisible(pickerWheel, {
          description: `Date of birth picker wheel ${wheel.index}`,
          timeout: 10_000,
        });
        await (await pickerWheel).fill(wheel.value);
      }
      await Gestures.waitAndTap(Matchers.getSystemElementByText('Done'), {
        elemDescription: 'Date picker Done',
      });
      return;
    }

    if (day !== 1 || month !== 1) {
      throw new Error(
        'Android date of birth picker only supports 1 January; pick another year',
      );
    }
    await Gestures.waitAndTap(
      Matchers.getElementByAndroidUIAutomator(
        '.resourceId("android:id/date_picker_header_year")',
      ),
      { elemDescription: 'Date picker year header' },
    );
    await Gestures.waitAndTap(
      Matchers.getElementByAndroidUIAutomator(
        `new UiScrollable(new UiSelector().resourceId("android:id/date_picker_year_picker")).scrollIntoView(new UiSelector().text("${year}"))`,
      ),
      { elemDescription: `Date picker year ${year}` },
    );
    await Gestures.waitAndTap(
      Matchers.getElementByAndroidUIAutomator(
        '.resourceId("android:id/button1")',
      ),
      { elemDescription: 'Date picker OK' },
    );
  }

  async fillBasicInfo(info: KycBasicInfo): Promise<void> {
    await Assertions.expectElementToBeVisible(this.firstNameInput, {
      description: 'Basic info first name should be visible',
      timeout: 30_000,
    });
    await Gestures.typeText(this.firstNameInput, info.firstName, {
      elemDescription: 'First name',
    });
    await Gestures.typeText(this.lastNameInput, info.lastName, {
      elemDescription: 'Last name',
    });
    await Gestures.typeText(this.phoneInput, info.mobileNumberLocal, {
      elemDescription: 'Mobile number',
    });
    await this.pickDateOfBirth(info.dateOfBirth);
    await Gestures.waitAndTap(this.basicInfoContinueButton, {
      elemDescription: 'Basic info continue',
      checkEnabled: true,
    });
  }

  async fillAddress(address: KycAddress): Promise<void> {
    await Assertions.expectElementToBeVisible(this.addressLine1Input, {
      description: 'Address line 1 should be visible',
      timeout: 30_000,
    });
    await Gestures.typeText(this.addressLine1Input, address.addressLine1, {
      elemDescription: 'Address line 1',
    });
    await Gestures.typeText(this.cityInput, address.city, {
      elemDescription: 'City',
    });
    await Gestures.typeText(this.postalCodeInput, address.postalCode, {
      elemDescription: 'Postal code',
    });
    await Gestures.waitAndTap(this.addressContinueButton, {
      elemDescription: 'Address continue',
      checkEnabled: true,
    });
  }
}

export default new KYCScreen();
