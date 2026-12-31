// Gợi ý model cho tin đầu tiên của một session Claude Code. Xét bằng vài từ trong tin, không hỏi AI; không chắc thì im lặng.
// Chỉ gợi ý trước tin đầu: đổi model giữa chừng làm agent phải nạp lại cả cuộc trò chuyện.
{
  const { tr } = typeof module === 'undefined' ? L10N : require('./l10n')
  // \b của JavaScript không hiểu chữ có dấu, nên tự đặt ranh giới từ.
  const words = s => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${s})(?![\\p{L}\\p{N}_])`, 'iu')
  const HARD = words('design|architect(?:ure)?|refactor(?:ing)?|debug(?:ging)?|root cause|race condition|deadlock|security|vulnerabilit(?:y|ies)|migrat(?:e|ion|ing)|review|audit|optimi[sz](?:e|ation|ing)|performance|rewrite|memory leak|crash(?:es|ed)?|flaky'
    + '|thiết kế|kiến trúc|gỡ lỗi|nguyên nhân|bảo mật|lỗ hổng|rà soát|soát|đánh giá|tối ưu|viết lại|tái cấu trúc|rò rỉ|treo máy')
  const SMALL = words('rename|typos?|spelling|reword|translate|bump|changelog|readme|đổi tên|chính tả|dịch|sửa chữ|chú thích')
  const READ = words('explain|summari[sz]e|find|where|which|list|what|how does|show me|describe|look up|read|giải thích|tóm tắt|tìm|ở đâu|chỗ nào|liệt kê|là gì|thế nào|đọc|mô tả|cho biết')
  const EDIT = words('add|fix|change|implement|write|create|build|update|remove|delete|make|replace|move|install|deploy|thêm|sửa|đổi|làm|viết|tạo|xây|xây dựng|cập nhật|xoá|xóa|bỏ|bổ sung|thay|gộp|cài|triển khai|chuyển')
  const TROUBLE = words('bugs?|errors?|fail(?:s|ed|ing|ure)?|broken|wrong|lỗi|hỏng|sai') // tìm chỗ hỏng thì khó đoán nặng hay nhẹ
  const family = o => { const x = (o?.options || []).flatMap(g => g.options || [g]).find(v => v.value === o.currentValue); return /haiku|sonnet|opus|fable/i.exec([o?.currentValue, x?.name, x?.description].join(' '))?.[0].toLowerCase() }

  const suggest = (text, options) => {
    const t = (text || '').normalize('NFC').trim(), model = (options || []).find(o => o.id === 'model'), now = family(model)
    if (t.length < 12 || t.startsWith('/') || !now) return null
    const has = v => (model.options || []).flatMap(g => g.options || [g]).some(x => x.value === v)
    const hard = HARD.test(t), small = !hard && SMALL.test(t) && t.length < 400, reads = !hard && READ.test(t) && !EDIT.test(t.replace(/(các|những|phần) thay đổi/giu, '')) && !TROUBLE.test(t)
    if (hard) return (now === 'haiku' || now === 'sonnet') && has('opus') ? { model: 'opus', name: 'Opus', effort: 'medium', now, why: tr('This looks like design, debugging or review. A larger model is less likely to need a second try.') } : null
    if ((small || reads) && (now === 'opus' || now === 'fable') && has('sonnet')) return { model: 'sonnet', name: 'Sonnet', effort: 'medium', now, why: small ? tr('This looks like a small, clear change. Sonnet uses less of your limit.') : tr('This looks like reading and explaining. Sonnet uses less of your limit.') }
    return null
  }
  if (typeof module !== 'undefined') module.exports = suggest; else window.suggest = suggest
}
