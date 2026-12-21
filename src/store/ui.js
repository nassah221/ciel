import { createSlice } from '@reduxjs/toolkit';

const { reducer, actions } = createSlice({
  name: 'ui',
  initialState: {
    sheetDetent: 'expanded',
    sheetCommand: null,
    sheetCommandSeq: 0,
    rulerToggleSeq: 0,
    rulerActive: false,
    navRetapMapSeq: 0,
  },
  reducers: {
    requestExpandSheet(state, action) {
      state.sheetCommandSeq += 1;
      state.sheetCommand = {
        type: 'expand',
        deviceId: action.payload ?? null,
        seq: state.sheetCommandSeq,
      };
    },
    requestCollapseSheet(state) {
      state.sheetCommandSeq += 1;
      state.sheetCommand = {
        type: 'collapse',
        deviceId: null,
        seq: state.sheetCommandSeq,
      };
    },
    setSheetDetent(state, action) {
      state.sheetDetent = action.payload;
    },
    toggleRuler(state) {
      state.rulerToggleSeq += 1;
    },
    setRulerActive(state, action) {
      state.rulerActive = Boolean(action.payload);
    },
    triggerNavRetapMap(state) {
      state.navRetapMapSeq += 1;
    },
  },
});

export { actions as uiActions };
export { reducer as uiReducer };
