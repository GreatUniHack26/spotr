import pathlib
d=pathlib.Path(__file__).parent
import re
L=(180,242,46)
def mix(c):
  r,g,b=c
  import colorsys
  h,l,s=colorsys.rgb_to_hls(r/255,g/255,b/255)
  if not(0.18<=h<=0.28 and s>0.3): return None
  pb=sum(x*y for x,y in zip(c,L))/sum(y*y for y in L);eb=sum((x-pb*y)**2 for x,y in zip(c,L))
  pw=sum((255-x)*(255-y) for x,y in zip(c,L))/sum((255-y)**2 for y in L);ew=sum((x-(pw*y+(1-pw)*255))**2 for x,y in zip(c,L))
  if eb<=ew: p,o=pb,'#000'
  else: p,o=pw,'#fff'
  p=max(0,min(1,p))
  return 'var(--lime)' if p>.985 else f'color-mix(in srgb,var(--lime) {p*100:.0f}%,{o})'
def recolor(t):
  t=t.replace('--lime:#B4F22E','--lime:@@LIME@@')
  def hx(m):
    v=m.group(1);r=mix(tuple(int(v[i:i+2],16) for i in (0,2,4)));return r or m.group(0)
  def rg(m):
    r=mix(tuple(int(m.group(i)) for i in (1,2,3)))
    if not r: return m.group(0)
    a=m.group(4)
    return r if a is None else f'color-mix(in srgb,{r} {float(a)*100:g}%,transparent)'
  t=re.sub(r'#([0-9A-Fa-f]{6})\b',hx,t)
  t=re.sub(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)',rg,t)
  return t.replace('@@LIME@@','#B4F22E')
h=(d/'shell.html').read_text()
js=recolor('\n'.join((d/f'app{i}.js').read_text() for i in range(1,8)))
h=h.replace('/*CSS*/',recolor((d/'style.css').read_text()+(d/'theme.css').read_text()+(d/'wk.css').read_text())).replace('/*CAT*/',(d/'catalogue.json').read_text()).replace('/*BODY*/',(d/'body.json').read_text()).replace('/*WMA*/',(d/'wordmark_a.b64').read_text().strip()).replace('/*WM*/',(d/'wordmark_w.b64').read_text().strip()).replace('/*JS*/',js)
(d/'spotr-mockup.html').write_text(h);print(len(h))
