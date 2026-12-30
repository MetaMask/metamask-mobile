import { strings } from '../../../../locales/i18n';
import type { PredictExploreSport } from './types';

export const getExploreSportTitle = ({
  id,
  title,
}: PredictExploreSport): string =>
  strings(`predict_next.home_categories.${id}`, { defaultValue: title });
