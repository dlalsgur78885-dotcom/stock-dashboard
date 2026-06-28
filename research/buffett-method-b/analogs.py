"""현재 국면(밸류 거품 + 신용/경기 초록)과 유사한 과거 시점 탐색.
금리차(yc2)는 일별 T10Y2Y가 있으면 그걸, 없으면 월별 GS10-GS2로 계산."""
import os, pandas as pd, numpy as np, statsmodels.api as sm, socket
socket.setdefaulttimeout(60)

def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
def rec(id):
    df=pd.read_csv(f'rec_{id}.csv'); df.columns=['d','v']; df['d']=pd.to_datetime(df['d'])
    df['v']=pd.to_numeric(df['v'],errors='coerce')
    return df.dropna().set_index('d')['v']

gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
M='ME'
gdp_m=gdp.resample(M).last().ffill();profit_m=profit.resample(M).last().ffill()
gs10_m=gs10.resample(M).mean();cpi_m=cpi.resample(M).last();wil_m=wil.resample(M).last()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
df=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()
X=sm.add_constant(df[['real10y','ps']]); m=sm.OLS(df['buffett'],X).fit()
df['gap']=df['buffett']-m.predict(X); df['zB']=(df['gap']-df['gap'].mean())/df['gap'].std()

# 신용/경기 신호 (월말 리샘플)
if os.path.exists('rec_T10Y2Y.csv'):
    yc2=rec('T10Y2Y').resample(M).last(); ycsrc='T10Y2Y(daily)'
else:
    gs2=rec('GS2').resample(M).last(); yc2=(gs10_m-gs2).dropna(); ycsrc='GS10-GS2(monthly)'
hy  =rec('BAMLH0A0HYM2').resample(M).last()
sahm=rec('SAHMREALTIME').resample(M).last()

p=pd.DataFrame({'zB':df['zB'],'buffett':df['buffett'],'yc2':yc2,'hy':hy,'sahm':sahm}).dropna(subset=['zB'])

# 신용/경기 '초록' 판정: 금리차 양수 & HY<4.5 & Sahm<0.5
def calm(r):
    ok=True
    if pd.notna(r.yc2): ok&= r.yc2>0
    if pd.notna(r.hy):  ok&= r.hy<4.5
    if pd.notna(r.sahm):ok&= r.sahm<0.5
    return ok
p['calm']=p.apply(calm,axis=1)

now=p.iloc[-1]
print(f"금리차 출처: {ycsrc}")
print(f"현재({p.index[-1].date()}): zB={now.zB:+.2f}  버핏={now.buffett:.0f}  yc2={now.yc2:+.2f} hy={now.hy:.2f} sahm={now.sahm:.2f}  calm={now.calm}")

# 현재 국면 = 밸류 극단(zB>=1.5) + calm
regime=p[(p.zB>=1.5)&(p.calm)]
print(f"\n=== 밸류 거품(zB>=1.5) + 신용/경기 초록 인 달: {len(regime)}개 ===")
grp=(regime.index.to_series().diff()>pd.Timedelta(days=70)).cumsum()
for _,seg in regime.groupby(grp):
    print(f"  {seg.index[0].date()} ~ {seg.index[-1].date()}  ({len(seg)}개월)  zB {seg.zB.min():+.1f}~{seg.zB.max():+.1f}  버핏 {seg.buffett.min():.0f}~{seg.buffett.max():.0f}")

# 현재와 가장 닮은 달 (표준화 거리)
# 주: 일별 HY 스프레드는 이 환경의 fredgraph에서 최근 3년만 받아져(2023~) 과거 NaN.
#     전체 기간이 있는 zB·yc2·sahm으로만 거리 계산. HY는 현재값만 참고 표기.
feat=['zB','yc2','sahm']
z=(p[feat]-p[feat].mean())/p[feat].std()
d2=((z-z.iloc[-1])**2).sum(axis=1)
print("\n=== 현재와 가장 닮은 과거 달 (다차원 거리, 최근 24개월 제외) ===")
cand=d2.iloc[:-24].sort_values().head(8)
for dt,dist in cand.items():
    r=p.loc[dt]
    print(f"  {dt.date()}  dist={dist:.2f}  zB={r.zB:+.2f} 버핏={r.buffett:.0f} yc2={r.yc2:+.2f} hy={r.hy:.2f} sahm={r.sahm:.2f}")
