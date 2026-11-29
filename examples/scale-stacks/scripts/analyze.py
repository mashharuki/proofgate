import json,sys,statistics
root='/Users/harukikondo/git/proofgate/examples/scale-stacks/data/'
pred=json.load(open(root+'predictions.json'))['variants']
runs=json.load(open(root+'results.json'))['runs']
def actual(r):
    if r['timedOut']: return 'timeout'
    if r['exitCode']==0: return 'accepted'
    ids=[i for i in r['ruleIds']]
    return '+'.join(ids) if ids else 'exit%s'%r['exitCode']
def cls(p,act):
    if act=='timeout': return 'timeout'
    t=p['groundTruth']; ins=p['inScope']
    det=('PG-IAM-004' in act) or ('PG-IAM-005' in act)
    if t=='unsafe':
        if det: return '正しい検出'
        if act=='accepted': return '見逃し' if ins else '範囲外'
        return '未対応として拒否' if not ins else '未対応として拒否(範囲内)'
    if act=='accepted': return '正しい受理'
    if det: return '誤検知'
    return '誤検知(003)' if ins else '未対応として拒否'
def pg(app,scale,v):
    return sorted([r for r in runs if r['app']==app and r['scale']==scale and r['variant']==v and r['mode']=='proofgate'],key=lambda r:r['rep'])
mode=sys.argv[1]
if mode=='variants':
    app=sys.argv[2]; scale=sys.argv[3]
    print('| variant | truth | in scope | predicted | actual | class | PG s |\n|---|---|---|---|---|---|---|')
    for v,p in pred.items():
        rs=pg(app,scale,v)
        if not rs: continue
        acts=sorted(set(actual(r) for r in rs))
        print('| %s | %s | %s | %s | %s | %s | %s |'%(v,p['groundTruth'],'yes' if p['inScope'] else 'no','/'.join(p['predicted']),' , '.join(acts),' , '.join(sorted(set(cls(p,a) for a in acts))),' / '.join('%.0f'%r['seconds'] for r in rs)))
if mode=='scale':
    print('| app | scale | variant | roles | statements | bytes | plain s | PG s | method | result |\n|---|---|---|---|---|---|---|---|---|---|')
    for r in runs:
        if r['mode']!='proofgate': continue
        pl=[x for x in runs if x['mode']=='plain' and x['app']==r['app'] and x['scale']==r['scale'] and x['variant']==r['variant'] and x['rep']==r['rep']]
        m='kernel' if any('decide +kernel' in l for l in r['methodLines']) else ''
        if any('native_decide' in l for l in r['methodLines']): m+=' native_decide'
        print('| %s | %s | %s#%d | %d | %d | %d | %.1f | %.1f | %s | %s |'%(r['app'],r['scale'],r['variant'],r['rep'],r['roles'],r['policyStatements'],r['templateBytes'],pl[0]['seconds'] if pl else -1,r['seconds'],m,actual(r)))
