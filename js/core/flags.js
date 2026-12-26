/**
 * 症状の流れにある「受診のサイン」を、検査の一覧や施術でも使える形にする。
 * 流れでは 1 つずつ聞くが、ほかの画面では、先に見ておく一覧として出す。
 */
export const flagsOf = symptom => symptom.items.filter(i => i.type === 'check').map(i => ({
  id: i.id, label: i.name, lead: i.ask, signs: i.list, why: i.why, sources: i.sources, unverified: i.unverified,
}));
