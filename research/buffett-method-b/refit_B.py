"""Refit Method B on the dashboard's own Buffett definition (Wilshire/GDP)
   so coefficients are consistent with the live dashboard. Emit JS constants."""
import pandas as pd, numpy as np, statsmodels.api as sm, json

def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp'); profit=load('profit'); gs10=load('dgs10'); cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]

M='ME'
gdp_m=gdp.resample(M).last().ffill()
profit_m=profit.resample(M).last().ffill()
gs10_m=gs10.resample(M).mean()
cpi_m=cpi.resample(M).last()
wil_m=wil.resample(M).last()

infl=cpi_m.pct_change(12,fill_method=None)*100
exp_infl=infl.rolling(120,min_periods=36).mean()
real10y=gs10_m-exp_infl

buffett=wil_m/gdp_m*100          # SAME definition as dashboard fetchBuffett
profit_share=profit_m/gdp_m*100

df=pd.DataFrame({'buffett':buffett,'real10y':real10y,'profit_share':profit_share}).dropna()
X=sm.add_constant(df[['real10y','profit_share']])
m=sm.OLS(df['buffett'],X).fit()
df['fair']=m.predict(X)
df['gap']=df['buffett']-df['fair']
mu,sd=df['gap'].mean(),df['gap'].std()
df['z']=(df['gap']-mu)/sd

a,b,c=m.params['const'],m.params['real10y'],m.params['profit_share']
print('=== Wilshire-based Method B fit ===')
print(f'fair = {a:.4f} + {b:.4f}*real10y + {c:.4f}*profit_share   R2={m.rsquared:.3f}')
print(f'gap mean={mu:.4f}  std={sd:.4f}   n={len(df)}  {df.index[0].date()}->{df.index[-1].date()}')

def at(date):
    i=df.index[df.index.get_indexer([pd.Timestamp(date)],method='nearest')[0]]
    r=df.loc[i]; pct=(df['gap']<r['gap']).mean()*100
    return i.date(),r['buffett'],r['fair'],r['gap'],r['z'],pct
print('\n=== key dates (date, buffett, fair, gap, z, pctile) ===')
for d in ['2000-03-31','2007-10-31','2021-11-30','2025-10-31',df.index[-1].strftime('%Y-%m-%d')]:
    print(f'{d}: ', tuple(round(x,2) if isinstance(x,(int,float,np.floating)) else x for x in at(d)))

# z thresholds -> percentile
for zt in [0.75,1.0,1.5,2.0]:
    print(f'z={zt}: gap={mu+zt*sd:6.1f}%p  pctile={(df["z"]<zt).mean()*100:4.1f}%')

const={'a':round(a,4),'b':round(b,4),'c':round(c,4),
       'gapMean':round(mu,4),'gapStd':round(sd,4),
       'fitStart':str(df.index[0].date()),'fitEnd':str(df.index[-1].date()),'r2':round(m.rsquared,3)}
print('\nJS_CONST='+json.dumps(const))
open('methodB_const.json','w').write(json.dumps(const,indent=2))
