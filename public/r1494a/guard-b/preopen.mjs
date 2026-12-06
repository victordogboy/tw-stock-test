// Guard B uses the original gate and original reversal sleeve from the shared
// Ratio175 replay. Guard-specific fills and portfolio balances are separate.
export function evaluatePreopen(report) {
 const plan = report.checkpoint_plan;
 const audit = report.shadow_replay;
 const signal = report.signal_date;
 const trade = report.trade_date;
 if (!plan || report.model !== 'C31' || report.status !== 'checkpoint_plan_ready' ||
     !audit?.source_verified || audit.source_last !== signal || audit.replay_last !== signal ||
     audit.pending_session !== trade || trade <= signal ||
     [audit.missing_minute_count, audit.position_mismatch_days, audit.target_mismatch_days,
      audit.entrant_mismatch_days].some(n => n !== 0)) throw Error('共用重播日期或部位校驗未通過');
 const days = plan.snapshots.slice(-10);
 if (days.length !== 10 || days.at(-1).date !== signal ||
     days.some((d,i) => (i && d.date <= days[i-1].date) || !Number.isInteger(d.shadow_side) ||
                       d.shadow_side < 0 || !Number.isFinite(d.market) || d.market <= 0)) throw Error('缺少交接期的反彈狀態');
 if(typeof plan.gate_open !== 'boolean' || typeof plan.reversal_watch !== 'boolean') throw Error('共用開關未確認');
 const held = days.at(-1).shadow_side > 0;
 const market3 = days.at(-1).market / days.at(-4).market - 1;
 const floor = plan.gate_open && days.some(d=>d.shadow_side>0) && (held || market3>0);
 if (![0,1].includes(days.at(-1).prior)) throw Error('缺少訊號日開關');
 return {signal,trade,floor,market3,signalGate:Boolean(days.at(-1).prior),gate:plan.gate_open,reversalWatch:plan.reversal_watch,
  baseEntries:plan.candidates.filter(c=>c.method.startsWith('BUY_')).length};
}
