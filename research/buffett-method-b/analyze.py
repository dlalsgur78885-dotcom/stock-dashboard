"""
Method B (Buffett regression residual) vs Method C (Excess CAPE Yield)
as Nasdaq bubble-collapse signals. Also computes RAW (non-rate-adjusted)
versions to expose the "rates-as-justification" trap.
"""
import pandas as pd, numpy as np

def load(name):
    return pd.read_csv(f'fred_{name}.csv', index_col=0, parse_dates=True).iloc[:,0]

mktcap=load('mktcap'); gdp=load('gdp'); profit=load('profit')
dgs10=load('dgs10'); cpi=load('cpi'); nasdaq=load('nasdaq')

M='ME'
gdp_m   =gdp.resample(M).last().ffill()
mktcap_m=mktcap.resample(M).last().ffill()
profit_m=profit.resample(M).last().ffill()
dgs10_m =dgs10.resample(M).mean()
cpi_m   =cpi.resample(M).last()
ndq_m   =nasdaq.resample(M).last()

# expected inflation = trailing 10y avg CPI YoY (Shiller-style) -> real 10Y
infl=cpi_m.pct_change(12)*100
exp_infl=infl.rolling(120,min_periods=36).mean()
real10y=dgs10_m-exp_infl

buffett=(mktcap_m/1000)/gdp_m*100        # %
profit_share=profit_m/gdp_m*100          # %

# ---- Shiller CAPE (multpl) ----
sh=pd.read_csv('cape_multpl.csv', parse_dates=['date'])
cape=sh.set_index('date')['cape'].dropna()
cape_m=cape.resample(M).last().ffill()

# ===== assemble =====
df=pd.DataFrame({'buffett':buffett,'profit_share':profit_share,'real10y':real10y,
                 'dgs10':dgs10_m,'cape':cape_m,'nasdaq':ndq_m}).dropna()
df=df[df.index>='1971-02-01']   # Nasdaq era

# ---- Method C: ECY = 1/CAPE - real10Y (decimal pts). signal = -ECY (high=overvalued) ----
df['ecy']=(1/df['cape'])*100 - df['real10y']
# ---- Method B: residual of buffett ~ real10y + profit_share ----
import statsmodels.api as sm
X=sm.add_constant(df[['real10y','profit_share']])
modelB=sm.OLS(df['buffett'],X).fit()
df['buffett_fair']=modelB.predict(X)
df['resid_B']=df['buffett']-df['buffett_fair']

def z(s): return (s-s.mean())/s.std()
df['z_buffett_raw']=z(df['buffett'])      # raw level
df['z_B']         =z(df['resid_B'])       # rate-adjusted Buffett
df['z_cape_raw']  =z(df['cape'])          # raw CAPE
df['z_C']         =z(df['ecy'])           # high ECY z = cheap -> flip for "overvalued"
df['z_C_signal']  =-df['z_C']             # high = overvalued

print('\n=== Method B regression ===')
print(modelB.params.round(3).to_dict(), '  R2=%.3f'%modelB.rsquared)

# ===== forward Nasdaq performance =====
df['fwd_ret_2y']=df['nasdaq'].shift(-24)/df['nasdaq']-1
# forward max drawdown over next 24m
nd=df['nasdaq']
fdd=[]
for i in range(len(nd)):
    w=nd.iloc[i:i+25]
    fdd.append(w.min()/nd.iloc[i]-1 if len(w)>1 else np.nan)
df['fwd_maxdd_2y']=fdd

signals={'RAW Buffett':'z_buffett_raw','Method B (rate-adj Buffett)':'z_B',
         'RAW CAPE':'z_cape_raw','Method C (ECY)':'z_C_signal'}

print('\n=== Predictive power: corr(signal, forward Nasdaq) ===')
print(f'{"signal":30s} {"corr 2y ret":>12s} {"corr 2y maxDD":>14s}')
for name,col in signals.items():
    v=df[[col,'fwd_ret_2y','fwd_maxdd_2y']].dropna()
    c1=v[col].corr(v['fwd_ret_2y']); c2=v[col].corr(v['fwd_maxdd_2y'])
    print(f'{name:30s} {c1:12.3f} {c2:14.3f}')
print('(more negative = better: high signal precedes low returns / deep drawdowns)')

# ===== signal at each Nasdaq peak =====
peaks={'dotcom 2000-03':'2000-03-31','gfc 2007-10':'2007-10-31','covid/tech 2021-11':'2021-11-30'}
print('\n=== Signal z-score at each Nasdaq peak (percentile rank in sample) ===')
hdr=f'{"peak":20s}'+''.join(f'{n[:14]:>16s}' for n in signals)
print(hdr)
def pct(col,val): return (df[col]<val).mean()*100
for pname,pdate in peaks.items():
    idx=df.index[df.index.get_indexer([pd.Timestamp(pdate)],method='nearest')[0]]
    row=df.loc[idx]
    cells=''
    for col in signals.values():
        cells+=f'{row[col]:>7.2f}({pct(col,row[col]):3.0f}%)'
    print(f'{pname:20s}{cells}')

# forward drawdown that actually followed each peak
print('\n=== Actual forward 2y Nasdaq max drawdown after each peak ===')
for pname,pdate in peaks.items():
    idx=df.index[df.index.get_indexer([pd.Timestamp(pdate)],method='nearest')[0]]
    print(f'{pname:20s} {df.loc[idx,"fwd_maxdd_2y"]*100:6.1f}%')

# latest reading
print('\n=== Latest readings ===')
last=df.iloc[-1]
print('date',df.index[-1].date(),'| buffett %.0f'%last['buffett'],'| CAPE %.1f'%last['cape'],
      '| real10y %.2f'%last['real10y'])
for name,col in signals.items():
    print(f'{name:30s} z={last[col]:+.2f}  pct={pct(col,last[col]):.0f}%')

df.to_csv('signals_out.csv')
print('\nsaved signals_out.csv  (n=%d, %s -> %s)'%(len(df),df.index[0].date(),df.index[-1].date()))
