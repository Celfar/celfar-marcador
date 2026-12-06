// Un DOM minimo descrito como datos, con la misma forma que usa src/core/referencias.js:
// tagName, id, getAttribute, getAttributeNames, parentElement, children, childNodes, textContent.

export function nodo(etiqueta, atributos = {}, hijos = []) {
  const el = {
    nodeType: 1,
    tagName: etiqueta.toUpperCase(),
    id: atributos.id || '',
    parentElement: null,
    _atributos: atributos,
    getAttribute(n) {
      return Object.prototype.hasOwnProperty.call(atributos, n) ? String(atributos[n]) : null
    },
    getAttributeNames() {
      return Object.keys(atributos)
    },
  }
  el.childNodes = hijos.map((h) => {
    if (typeof h === 'string') return { nodeType: 3, nodeValue: h, textContent: h, parentElement: el }
    h.parentElement = el
    return h
  })
  el.children = el.childNodes.filter((h) => h.nodeType === 1)
  Object.defineProperty(el, 'textContent', {
    get() {
      return el.childNodes.map((h) => h.textContent).join('')
    },
  })
  return el
}

/** Busca el primer descendiente con ese id. */
export function porId(raiz, id) {
  if (raiz.id === id) return raiz
  for (const h of raiz.children || []) {
    const r = porId(h, id)
    if (r) return r
  }
  return null
}
