const Runtime = require('jest-runtime').default;

class NoCopyRuntime extends Runtime {
  getAllCoverageInfoCopy() {
    return this._environment.global.__coverage__;
  }
}

module.exports = NoCopyRuntime;
