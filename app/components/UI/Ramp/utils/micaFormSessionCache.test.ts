import {
  setSourceOfIncomeData,
  getSourceOfIncomeData,
  setAdditionalDetailsNationalityData,
  getAdditionalDetailsNationalityData,
  clearSessionCache,
} from './micaFormSessionCache';

describe('micaFormSessionCache', () => {
  afterEach(() => {
    clearSessionCache('test-quote-1');
    clearSessionCache('test-quote-2');
  });

  describe('source of income', () => {
    it('stores and retrieves source of income data', () => {
      const data = {
        monthlyVolumeRange: '5000',
        sourceOfFundsType: 'savings',
      };

      setSourceOfIncomeData('test-quote-1', data);

      expect(getSourceOfIncomeData('test-quote-1')).toEqual(data);
    });

    it('returns undefined for unset quote', () => {
      expect(getSourceOfIncomeData('never-set')).toBeUndefined();
    });

    it('isolates data by quote ID', () => {
      const data1 = {
        monthlyVolumeRange: '5000',
        sourceOfFundsType: 'savings',
      };
      const data2 = {
        monthlyVolumeRange: '10000',
        sourceOfFundsType: 'salary',
      };

      setSourceOfIncomeData('test-quote-1', data1);
      setSourceOfIncomeData('test-quote-2', data2);

      expect(getSourceOfIncomeData('test-quote-1')).toEqual(data1);
      expect(getSourceOfIncomeData('test-quote-2')).toEqual(data2);
    });
  });

  describe('additional details nationality', () => {
    it('stores and retrieves nationality data', () => {
      const data = {
        employmentStatus: 'employed',
        countryOfCitizenship: 'DE',
      };

      setAdditionalDetailsNationalityData('test-quote-1', data);

      expect(getAdditionalDetailsNationalityData('test-quote-1')).toEqual(
        data,
      );
    });

    it('returns undefined for unset quote', () => {
      expect(
        getAdditionalDetailsNationalityData('never-set'),
      ).toBeUndefined();
    });

    it('isolates data by quote ID', () => {
      const data1 = {
        employmentStatus: 'employed',
        countryOfCitizenship: 'DE',
      };
      const data2 = {
        employmentStatus: 'self_employed',
        countryOfCitizenship: 'FR',
      };

      setAdditionalDetailsNationalityData('test-quote-1', data1);
      setAdditionalDetailsNationalityData('test-quote-2', data2);

      expect(getAdditionalDetailsNationalityData('test-quote-1')).toEqual(
        data1,
      );
      expect(getAdditionalDetailsNationalityData('test-quote-2')).toEqual(
        data2,
      );
    });
  });

  describe('cache management', () => {
    it('clears cache for a quote', () => {
      const sourceData = {
        monthlyVolumeRange: '5000',
        sourceOfFundsType: 'savings',
      };
      const nationalityData = {
        employmentStatus: 'employed',
        countryOfCitizenship: 'DE',
      };

      setSourceOfIncomeData('test-quote-1', sourceData);
      setAdditionalDetailsNationalityData('test-quote-1', nationalityData);

      clearSessionCache('test-quote-1');

      expect(getSourceOfIncomeData('test-quote-1')).toBeUndefined();
      expect(
        getAdditionalDetailsNationalityData('test-quote-1'),
      ).toBeUndefined();
    });

    it('does not affect other quotes when clearing', () => {
      const data1 = {
        monthlyVolumeRange: '5000',
        sourceOfFundsType: 'savings',
      };
      const data2 = {
        monthlyVolumeRange: '10000',
        sourceOfFundsType: 'salary',
      };

      setSourceOfIncomeData('test-quote-1', data1);
      setSourceOfIncomeData('test-quote-2', data2);

      clearSessionCache('test-quote-1');

      expect(getSourceOfIncomeData('test-quote-1')).toBeUndefined();
      expect(getSourceOfIncomeData('test-quote-2')).toEqual(data2);
    });

    it('handles clearing non-existent cache', () => {
      expect(() => clearSessionCache('never-existed')).not.toThrow();
    });

    it('reuses cache object for same quote', () => {
      const sourceData = {
        monthlyVolumeRange: '5000',
        sourceOfFundsType: 'savings',
      };
      const nationalityData = {
        employmentStatus: 'employed',
        countryOfCitizenship: 'DE',
      };

      setSourceOfIncomeData('test-quote-1', sourceData);
      setAdditionalDetailsNationalityData('test-quote-1', nationalityData);

      expect(getSourceOfIncomeData('test-quote-1')).toEqual(sourceData);
      expect(getAdditionalDetailsNationalityData('test-quote-1')).toEqual(
        nationalityData,
      );
    });
  });
});
