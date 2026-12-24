interface SourceOfIncomeData {
  monthlyVolumeRange: string;
  sourceOfFundsType: string;
}

interface AdditionalDetailsNationalityData {
  employmentStatus: string;
  countryOfCitizenship: string;
}

interface MicaSessionCache {
  sourceOfIncome?: SourceOfIncomeData;
  additionalDetailsNationality?: AdditionalDetailsNationalityData;
}

const sessionCache = new Map<string, MicaSessionCache>();

export function getSessionCache(quoteId: string): MicaSessionCache {
  let cache = sessionCache.get(quoteId);
  if (!cache) {
    cache = {};
    sessionCache.set(quoteId, cache);
  }
  return cache;
}

export function setSourceOfIncomeData(
  quoteId: string,
  data: SourceOfIncomeData,
): void {
  const cache = getSessionCache(quoteId);
  cache.sourceOfIncome = data;
}

export function getSourceOfIncomeData(
  quoteId: string,
): SourceOfIncomeData | undefined {
  return getSessionCache(quoteId).sourceOfIncome;
}

export function setAdditionalDetailsNationalityData(
  quoteId: string,
  data: AdditionalDetailsNationalityData,
): void {
  const cache = getSessionCache(quoteId);
  cache.additionalDetailsNationality = data;
}

export function getAdditionalDetailsNationalityData(
  quoteId: string,
): AdditionalDetailsNationalityData | undefined {
  return getSessionCache(quoteId).additionalDetailsNationality;
}

export function clearSessionCache(quoteId: string): void {
  sessionCache.delete(quoteId);
}
