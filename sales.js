const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s/g, '')
const contact = row => {
  const key = normalize(row.contact)
  return /^[+\d()-]+$/.test(key) ? key.replace(/[()-]/g, '').replace(/^\+?86(?=1\d{10}$)/, '') : key
}
export function related(rows, lead) {
  return rows.filter(r => r.id !== lead.id && contact(r) === contact(lead))
    .map(r => ({ id:r.id, need:r.need, quality:r.sales?.quality }))
}
export function totals({sales:s}) {
  const amount = s?.order ? s.quotes.at(-1).cents : 0
  const paid = s?.payments.reduce((n,p) => n + (p.voidReason ? 0 : p.cents), 0) || 0
  return { amount, paid, due:amount-paid }
}
function check(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message), {status})
}
export function transact(rows, lead, body) {
  const s = lead.sales ??= {version:0,quotes:[],payments:[]}
  check(body?.version === s.version, '记录已变化，请重新打开', 409)
  const field = key => {
    const v = body[key]
    check(typeof v === 'string' && v.trim() && v.length <= 1000, '请填写完整，单项不超过 1000 字')
    return v.trim()
  }
  const money = () => {
    const value = field('amount')
    check(/^\d{1,10}(\.\d{1,2})?$/.test(value) && Number(value)>0, '金额须大于零，最多两位小数')
    return Math.round(Number(value)*100)
  }
  const at = new Date().toISOString()
  const revision = s.quotes.length
  let message
  if (body.action === 'qualify') {
    const quality = field('quality')
    check(!revision && ['有效','重复','测试','无效'].includes(quality), '无法修改核定结果')
    if (quality === '有效') {
      check(!related(rows,lead).some(r=>r.quality==='有效' && normalize(r.need)===normalize(lead.need)), '同一联系方式和需求已核定，请关联主咨询',409)
    } else {
      check(!rows.some(r=>r.sales?.primary===lead.id), '已有重复咨询关联，请先解除关联')
    }
    const primary = quality==='重复' ? field('primary') : ''
    if (primary) check(rows.some(r=>r.id===primary && r!==lead && r.sales?.quality==='有效'), '请输入已核定有效的主咨询编号')
    Object.assign(s,{quality,primary,reason:field('reason')})
    message = '咨询核定为'+quality+' '+primary+' '+s.reason
  } else {
    check(s.quality==='有效','请先核定有效咨询')
    if (body.action==='quote') {
      check(!s.order,'成交报价已锁定')
      s.quotes.push({at,cents:money(),scope:field('scope')})
      message='报价 V'+(revision+1)
    } else if (body.action==='confirm') {
      check(!s.order && revision && body.revision===revision,'请确认最新报价')
      s.order={at,revision,proof:field('proof')}
      lead.status='已成交'
      message='客户确认报价 V'+revision
    } else {
      check(s.order,'缺少客户订单确认')
      if (body.action==='accept') {
        check(!s.acceptance && lead.project?.state==='已验收','请先完成制作验收，且勿重复确认')
        s.acceptance={at,proof:field('proof'),projectVersion:lead.project.version}
        message='客户确认交付'
      } else if (body.action==='pay') {
        const cents=money(), ref=field('ref'), date=field('date')
        check(/^\d{4}-\d\d-\d\d$/.test(date) && Date.parse(date)>=0 && new Date(date).toISOString().startsWith(date) && date<=new Date(Date.now()+28800000).toISOString().slice(0,10),'到账日期无效')
        check(cents<=totals(lead).due,'金额超过待收款')
        check(!rows.some(r=>r.sales?.payments.some(p=>!p.voidReason && normalize(p.ref)===normalize(ref))),'流水号已登记',409)
        s.payments.push({at,cents,ref,date})
        message='登记到账 '+ref
      } else {
        const payment=s.payments.find(p=>p.ref===body.ref)
        check(body.action==='void' && payment && !payment.voidReason,'无效操作')
        Object.assign(payment,{voidReason:field('reason'),voidAt:at})
        message='冲销 '+payment.ref
      }
    }
  }
  s.version++
  return message
}
