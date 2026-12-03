// PROTOTYPE-DO-NOT-MERGE
// Error scenarios: SLE-25 board rows 01-11 (see prototypeErrorScenarios.ts).
// Reuses KP-23 (KalshiPrototypeStepUp) for row 05.
import React, { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import {
  AvatarIcon,
  AvatarIconSeverity,
  Box,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  IconName,
  ListItem,
  ListItemVariant,
  Text,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import KalshiPrototypeStepUp from './KalshiPrototypeStepUp';
import {
  PROTOTYPE_ERROR_SCENARIOS,
  getPrototypeErrorArt,
  getPrototypeErrorScreenBody,
  getPrototypeErrorStub,
  getPrototypeErrorStubLine,
  type PrototypeErrorScenarioId,
  type PrototypeErrorStubChain,
} from './prototypeErrorScenarios';
import KalshiPrototypeErrorHero from './KalshiPrototypeErrorHero';
import { KalshiPrototypeErrorFlowSelectorsIDs } from './KalshiPrototypeErrorFlow.testIds';

export const KalshiPrototypeErrorRoutes = {
  SCREEN: 'KalshiPrototypeErrorScreen',
  STEP_UP: 'KalshiPrototypeErrorStepUp',
  STUB: 'KalshiPrototypeErrorStub',
} as const;

// React Navigation param lists must remain type aliases for strict route keys.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type KalshiPrototypeErrorParamList = {
  KalshiPrototypeErrorScreen: undefined;
  KalshiPrototypeErrorStepUp: undefined;
  KalshiPrototypeErrorStub: { chain: PrototypeErrorStubChain; index: number };
};

const Stack = createNativeStackNavigator<KalshiPrototypeErrorParamList>();

type ErrorFlowNavigation =
  NativeStackNavigationProp<KalshiPrototypeErrorParamList>;

const FOLLOW_ON_NOTE = '[PROTO] Contact support is a follow-on, not in V1.';

/** The shared page frame: glass-aware header with back, body, footer. */
const ErrorPage = ({
  onBack,
  backTestID,
  children,
  footer,
  testID,
}: {
  onBack: () => void;
  backTestID: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  testID: string;
}) => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  return (
    <Box twClassName="flex-1 bg-default">
      <SafeAreaView
        edges={['right', 'bottom', 'left']}
        style={tw.style('flex-1')}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          onBack={onBack}
          backButtonProps={{ testID: backTestID }}
          includesTopInset
        />
        <ScrollView
          contentContainerStyle={tw.style('flex-grow pb-4')}
          testID={testID}
        >
          {children}
        </ScrollView>
        <Box twClassName="p-4 gap-2">{footer}</Box>
      </SafeAreaView>
    </Box>
  );
};

export interface KalshiPrototypeErrorScreenProps {
  errorScenario: PrototypeErrorScenarioId;
  onPrimary: () => void;
  onSecondary: () => void;
  onBack: () => void;
}

/**
 * The universal error screen from the board's template: tone icon, title,
 * the row's body line (or its checklist), a primary and a secondary button.
 *
 * @param props - The row and the three actions.
 * @returns The screen.
 */
export const KalshiPrototypeErrorScreen = ({
  errorScenario,
  onPrimary,
  onSecondary,
  onBack,
}: KalshiPrototypeErrorScreenProps) => {
  const row = PROTOTYPE_ERROR_SCENARIOS[errorScenario];
  const { checklist } = row.screen;
  const body = getPrototypeErrorScreenBody(errorScenario);
  return (
    <ErrorPage
      onBack={onBack}
      backTestID={KalshiPrototypeErrorFlowSelectorsIDs.BACK_BUTTON}
      testID={KalshiPrototypeErrorFlowSelectorsIDs.SCREEN}
      footer={
        <>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onPrimary}
            testID={KalshiPrototypeErrorFlowSelectorsIDs.PRIMARY_BUTTON}
          >
            {row.screen.primary}
          </Button>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onSecondary}
            testID={KalshiPrototypeErrorFlowSelectorsIDs.SECONDARY_BUTTON}
          >
            {row.screen.secondary}
          </Button>
          {row.screen.secondaryAction === 'followOnStub' ? (
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              twClassName="text-center"
              testID={KalshiPrototypeErrorFlowSelectorsIDs.FOLLOW_ON_NOTE}
            >
              {FOLLOW_ON_NOTE}
            </Text>
          ) : null}
        </>
      }
    >
      {/* The same layout KycPending uses: the hero as the title's top
          accessory, title and body centred. */}
      <Box
        twClassName={
          checklist ? 'px-4 pt-6 pb-4' : 'flex-1 justify-center px-4'
        }
      >
        <TitleStandard
          topAccessory={
            <KalshiPrototypeErrorHero
              art={getPrototypeErrorArt(errorScenario)}
              testID={KalshiPrototypeErrorFlowSelectorsIDs.HERO}
            />
          }
          title={
            <Text
              variant={TextVariant.HeadingLg}
              twClassName="w-full text-center"
            >
              {row.screen.title}
            </Text>
          }
          bottomLabel={
            body ? (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                twClassName="text-center"
              >
                {body}
              </Text>
            ) : undefined
          }
          titleWrapperProps={{ justifyContent: BoxJustifyContent.Center }}
          bottomLabelWrapperProps={{
            justifyContent: BoxJustifyContent.Center,
          }}
        />
      </Box>
      {checklist ? (
        <Box>
          {checklist.map((item, index) => (
            <ListItem
              key={item.code}
              variant={ListItemVariant.TwoLines}
              avatar={
                <AvatarIcon
                  iconName={index === 0 ? IconName.Card : IconName.FaceId}
                  severity={AvatarIconSeverity.Neutral}
                />
              }
              title={`${index + 1}. ${item.title}`}
              description={item.description}
              testID={`${KalshiPrototypeErrorFlowSelectorsIDs.CHECKLIST_ITEM}-${item.code}`}
            />
          ))}
        </Box>
      ) : null}
    </ErrorPage>
  );
};

export interface KalshiPrototypeErrorStubProps {
  errorScenario: PrototypeErrorScenarioId;
  chain: PrototypeErrorStubChain;
  index: number;
  /** Opens the next stub in the chain. */
  onNext: () => void;
  /** Closes the flow, back to Predictions. */
  onDone: () => void;
  onBack: () => void;
}

/**
 * A stand-in for the view a row leads to: its name, the code that led here,
 * and Continue (to the next stub) or Done (back to Predictions).
 *
 * @param props - Where the stub sits and its actions.
 * @returns The stub, or null when the chain has no such step.
 */
export const KalshiPrototypeErrorStub = ({
  errorScenario,
  chain,
  index,
  onNext,
  onDone,
  onBack,
}: KalshiPrototypeErrorStubProps) => {
  const step = getPrototypeErrorStub(errorScenario, chain, index);
  if (!step) {
    return null;
  }
  return (
    <ErrorPage
      onBack={onBack}
      backTestID={KalshiPrototypeErrorFlowSelectorsIDs.STUB_BACK_BUTTON}
      testID={KalshiPrototypeErrorFlowSelectorsIDs.STUB}
      footer={
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={step.hasNext ? onNext : onDone}
          testID={KalshiPrototypeErrorFlowSelectorsIDs.STUB_BUTTON}
        >
          {step.hasNext ? 'Continue' : 'Done'}
        </Button>
      }
    >
      <TitleStandard
        title={step.stub.title}
        bottomLabel={
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {getPrototypeErrorStubLine(errorScenario, step.stub)}
          </Text>
        }
        twClassName="px-4 pt-2 pb-4"
      />
    </ErrorPage>
  );
};

interface ErrorFlowProps {
  errorScenario: PrototypeErrorScenarioId;
  onLeave: () => void;
}

const useErrorNavigation = () => useNavigation<ErrorFlowNavigation>();

const ErrorScreenStep = ({ errorScenario, onLeave }: ErrorFlowProps) => {
  const navigation = useErrorNavigation();
  const row = PROTOTYPE_ERROR_SCENARIOS[errorScenario];
  const handlePrimary = useCallback(() => {
    switch (row.primaryAction) {
      case 'leave':
        onLeave();
        return;
      case 'stepUpThenStubs':
        navigation.push(KalshiPrototypeErrorRoutes.STEP_UP);
        return;
      default:
        navigation.push(KalshiPrototypeErrorRoutes.STUB, {
          chain: 'primary',
          index: 0,
        });
    }
  }, [navigation, onLeave, row.primaryAction]);
  const handleSecondary = useCallback(() => {
    if (row.screen.secondaryAction === 'followOnStub') {
      navigation.push(KalshiPrototypeErrorRoutes.STUB, {
        chain: 'followOn',
        index: 0,
      });
      return;
    }
    onLeave();
  }, [navigation, onLeave, row.screen.secondaryAction]);
  return (
    <KalshiPrototypeErrorScreen
      errorScenario={errorScenario}
      onPrimary={handlePrimary}
      onSecondary={handleSecondary}
      onBack={onLeave}
    />
  );
};

/** Row 05 reuses the real KP-23 step-up page; Continue opens its stub. */
const StepUpStep = ({ onLeave }: ErrorFlowProps) => {
  const navigation = useErrorNavigation();
  return (
    <KalshiPrototypeStepUp
      onContinue={() =>
        navigation.push(KalshiPrototypeErrorRoutes.STUB, {
          chain: 'primary',
          index: 0,
        })
      }
      onNotNow={onLeave}
    />
  );
};

const StubStep = ({ errorScenario, onLeave }: ErrorFlowProps) => {
  const navigation = useErrorNavigation();
  const { params } =
    useRoute<
      RouteProp<
        KalshiPrototypeErrorParamList,
        typeof KalshiPrototypeErrorRoutes.STUB
      >
    >();
  return (
    <KalshiPrototypeErrorStub
      errorScenario={errorScenario}
      chain={params.chain}
      index={params.index}
      onNext={() =>
        navigation.push(KalshiPrototypeErrorRoutes.STUB, {
          chain: params.chain,
          index: params.index + 1,
        })
      }
      onDone={onLeave}
      onBack={() => navigation.goBack()}
    />
  );
};

/**
 * The error scenario's flow, opened from the Predictions card: the row's
 * screen, then (per the board) the real step-up page or stubs for the views
 * it leads to. Done, Not now and back from the screen close to Predictions.
 *
 * @param props - The row and how to leave.
 * @returns The flow's nested stack.
 */
const KalshiPrototypeErrorFlow = (props: ErrorFlowProps) => (
  <Stack.Navigator
    initialRouteName={KalshiPrototypeErrorRoutes.SCREEN}
    screenOptions={{ headerShown: false }}
  >
    <Stack.Screen name={KalshiPrototypeErrorRoutes.SCREEN}>
      {() => <ErrorScreenStep {...props} />}
    </Stack.Screen>
    <Stack.Screen name={KalshiPrototypeErrorRoutes.STEP_UP}>
      {() => <StepUpStep {...props} />}
    </Stack.Screen>
    <Stack.Screen name={KalshiPrototypeErrorRoutes.STUB}>
      {() => <StubStep {...props} />}
    </Stack.Screen>
  </Stack.Navigator>
);

export default KalshiPrototypeErrorFlow;
