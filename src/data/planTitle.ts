/** しおりの題は、先頭の「【…】」を外して出す。保存された題は変えない */
export const planTitle = (plan: { title: string }): string =>
  plan.title.replace(/^\s*【[^】]*】\s*/, '').trim() || plan.title;
