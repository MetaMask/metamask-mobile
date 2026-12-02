// TEMPORARY benchmark UI for TMCU-1960. Never merge.
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  Box,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  MODES,
  type BenchmarkResult,
  type ModeId,
  type OutputRow,
  getDeviceSummary,
  getOutputRows,
  runSpeedBenchmark,
  toMarkdown,
} from './runIntlBenchmark';

const LABEL_WIDTH = 'w-[28%]';
const CELL_WIDTH = 'w-[24%]';

const SectionTitle = ({ children }: { children: string }) => (
  <Text variant={TextVariant.HeadingSm} twClassName="mt-6 mb-2">
    {children}
  </Text>
);

const HeaderRow = ({ first }: { first: string }) => (
  <Box twClassName="flex-row border-b border-muted pb-1">
    <Text
      variant={TextVariant.BodyXs}
      color={TextColor.TextAlternative}
      twClassName={LABEL_WIDTH}
    >
      {first}
    </Text>
    {MODES.map((mode) => (
      <Text
        key={mode.id}
        variant={TextVariant.BodyXs}
        fontWeight={FontWeight.Bold}
        twClassName={`${CELL_WIDTH} text-right`}
      >
        {mode.label}
      </Text>
    ))}
  </Box>
);

const OutputTable = ({ rows }: { rows: OutputRow[] }) => (
  <Box>
    <HeaderRow first="Case (V8 expected)" />
    {rows.map((row) => (
      <Box key={row.label} twClassName="flex-row border-b border-muted py-2">
        <Box twClassName={LABEL_WIDTH}>
          <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
            {row.label}
          </Text>
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {row.expected}
          </Text>
        </Box>
        {MODES.map(({ id }) => {
          const value = row.values[id];
          const matches = value === row.expected;
          return (
            <Box
              key={id}
              twClassName={`${CELL_WIDTH} items-end justify-center`}
            >
              <Box
                twClassName={`rounded px-1 ${matches ? 'bg-success-muted' : 'bg-error-muted'}`}
              >
                <Text
                  variant={TextVariant.BodyXs}
                  color={
                    matches ? TextColor.SuccessDefault : TextColor.ErrorDefault
                  }
                >
                  {value}
                </Text>
              </Box>
            </Box>
          );
        })}
      </Box>
    ))}
    <Box twClassName="flex-row pt-2">
      <Text
        variant={TextVariant.BodyXs}
        color={TextColor.TextAlternative}
        twClassName={LABEL_WIDTH}
      >
        Matches V8
      </Text>
      {MODES.map(({ id }) => (
        <Text
          key={id}
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Bold}
          twClassName={`${CELL_WIDTH} text-right`}
        >
          {`${rows.filter((row) => row.values[id] === row.expected).length}/${rows.length}`}
        </Text>
      ))}
    </Box>
  </Box>
);

const fastestMode = (values: Record<ModeId, number>): ModeId =>
  MODES.reduce(
    (best, { id }) => (values[id] < values[best] ? id : best),
    MODES[0].id,
  );

const SpeedTable = ({ result }: { result: BenchmarkResult }) => (
  <Box>
    <HeaderRow first="Call" />
    {result.speed.map((row) => {
      const fastest = fastestMode(row.values);
      const ratio = row.values.polyfill / row.values.pr11854;
      return (
        <Box key={row.label} twClassName="border-b border-muted py-2">
          <Box twClassName="flex-row">
            <Box twClassName={LABEL_WIDTH}>
              <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
                {row.label}
              </Text>
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
              >
                {row.unit}
              </Text>
            </Box>
            {MODES.map(({ id }) => (
              <Text
                key={id}
                variant={TextVariant.BodySm}
                fontWeight={
                  id === fastest ? FontWeight.Bold : FontWeight.Medium
                }
                color={
                  id === 'polyfill' && ratio > 2
                    ? TextColor.ErrorDefault
                    : undefined
                }
                twClassName={`${CELL_WIDTH} text-right`}
              >
                {row.values[id].toFixed(2)}
              </Text>
            ))}
          </Box>
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            twClassName="text-right"
          >
            {`Polyfill is ${ratio.toFixed(1)}× PR 11854`}
          </Text>
        </Box>
      );
    })}
    <Text
      variant={TextVariant.BodyXs}
      color={TextColor.TextAlternative}
      twClassName="mt-2"
    >
      {`Median of ${result.rounds} rounds × ${result.timedCalls} calls. Took ${(result.durationMs / 1000).toFixed(1)} s.`}
    </Text>
  </Box>
);

const IntlBenchmarkButton = () => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const [isOpen, setIsOpen] = useState(false);
  const [outputs, setOutputs] = useState<OutputRow[]>([]);
  const [result, setResult] = useState<BenchmarkResult>();
  const [progress, setProgress] = useState<string>();
  const [copied, setCopied] = useState(false);
  const deviceSummary = useMemo(() => getDeviceSummary(), []);

  const open = useCallback(() => {
    setOutputs(getOutputRows());
    setIsOpen(true);
  }, []);

  const runTest = useCallback(async () => {
    setResult(undefined);
    setCopied(false);
    setProgress('Starting…');
    const next = await runSpeedBenchmark((done, total) =>
      setProgress(`Running ${done}/${total}…`),
    );
    setResult(next);
    setProgress(undefined);
  }, []);

  const copy = useCallback(() => {
    Clipboard.setString(toMarkdown(deviceSummary, outputs, result));
    setCopied(true);
  }, [deviceSummary, outputs, result]);

  return (
    <>
      <Pressable
        onPress={open}
        accessibilityLabel="Intl benchmark"
        style={({ pressed }) => [
          tw.style(
            'absolute right-4 h-11 w-11 items-center justify-center rounded-full bg-primary-default',
            pressed && 'opacity-70',
          ),
          { top: insets.top + 64, zIndex: 1000, elevation: 10 },
        ]}
      >
        <Icon name={IconName.Speedometer} color={IconColor.PrimaryInverse} />
      </Pressable>
      <Modal
        visible={isOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsOpen(false)}
      >
        <Box twClassName="flex-1 bg-default">
          <Box twClassName="flex-row items-center justify-between px-4 pt-4">
            <Text variant={TextVariant.HeadingMd}>Intl benchmark</Text>
            <ButtonIcon
              iconName={IconName.Close}
              size={ButtonIconSize.Md}
              onPress={() => setIsOpen(false)}
              accessibilityLabel="Close"
            />
          </Box>
          <ScrollView
            contentContainerStyle={tw.style('px-4', {
              paddingBottom: insets.bottom + 32,
            })}
          >
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              twClassName="mt-1"
            >
              {deviceSummary}
            </Text>
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              twClassName="mt-1"
            >
              Main = client-utils 3.4.0 today. PR 11854 = Hermes fallbacks.
              Polyfill = FormatJS (PR 40945). All use locale en and
              narrowSymbol.
            </Text>

            <SectionTitle>Output</SectionTitle>
            <OutputTable rows={outputs} />

            <SectionTitle>Speed</SectionTitle>
            <Button
              variant={ButtonVariant.Primary}
              isFullWidth
              isLoading={progress !== undefined}
              loadingText={progress}
              onPress={runTest}
            >
              {result ? 'Run again' : 'Run speed test'}
            </Button>
            {result ? (
              <Box twClassName="mt-4">
                <SpeedTable result={result} />
              </Box>
            ) : (
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
                twClassName="mt-2"
              >
                Takes a few seconds. Keep the app open while it runs.
              </Text>
            )}

            <Box twClassName="mt-6">
              <Button
                variant={ButtonVariant.Secondary}
                isFullWidth
                onPress={copy}
              >
                {copied ? 'Copied' : 'Copy results as Markdown'}
              </Button>
            </Box>
          </ScrollView>
        </Box>
      </Modal>
    </>
  );
};

export default IntlBenchmarkButton;
