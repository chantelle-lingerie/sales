'use strict'
const x = require('../index')
const check = (name, run, expected) => test(name, () => expect(run()).toEqual(expected))

const { addPrices, itemPrice } = x
// From examples/promo.js. No calls to a store or an external price source.
const discountEvery3rdItem = (cart) => {
    const sorted = [...cart.items].sort(({ price: a }, { price: b }) => a - b)
    const result = {
        c: Math.floor(cart.items.reduce((acc, { qty }) => acc + qty, 0) / 3),
        items: []
    }
    for (const item of sorted) {
        if (result.c <= 0) {
            result.items.push({ ...item, total: itemPrice(item) })
        } else if (result.c >= item.qty) {
            result.items.push({ ...item, total: item.qty })
        } else {
            result.items.push({
                ...item,
                total: addPrices(result.c, itemPrice({ ...item, qty: item.qty - result.c }))
            })
        }
        result.c -= item.qty
    }
    return {
        ...cart,
        items: result.items,
        total: addPrices(cart.shipping, ...result.items.map(({ total }) => total))
    }
}

function history(na, nb, h) {
    const products = { a: { id: 'a', price: 5, qty: na }, b: { id: 'b', price: 10, qty: nb } }
    const basket = discountEvery3rdItem({ shipping: 0, items: Object.values(products) })
    const order = { ...basket, invoiced: [], refunded: [], canceled: [] }
    let doc
    for (const [k, s, q] of h.split(' ')) {
        const op = { i: 'invoice', r: 'refund', c: 'cancel' }[k]
        const draft = x.order
            .total(order)
            [op]({ shipping: 0, items: [{ ...products[s], qty: +q }] })
        doc = draft.total(discountEvery3rdItem(draft))
        order[{ i: 'invoiced', r: 'refunded', c: 'canceled' }[k]].push(doc)
    }
    const ir = (id) => x.invariants.items.total(order).ir.find((row) => row.id === id).total
    return { doc, ir }
}
const row = (price, total = price, qty = 1, id = 'a') => ({ price, total, qty, id })
const start = (
    items,
    shipping = 0,
    total = x.addPrices(shipping, ...items.map((r) => r.total))
) => ({ items, shipping, total, invoiced: [], canceled: [], refunded: [] })
const act = (o, op, items = [], shipping = 0) => {
    const doc = x.orderCart(o)[op]({ items, shipping })
    o[{ invoice: 'invoiced', cancel: 'canceled', refund: 'refunded' }[op]].push(doc)
    return doc
}
const purchase = () => start([row(10)], 3)

check(
    '01 full B refund leaves no negative IR',
    () => {
        const { doc, ir } = history(1, 3, 'ib3 rb3')
        return [doc.total, doc.items[0].total, ir('b')]
    },
    [21, 21, 0]
)
check(
    '02 cancel then refund stays within the A invoice',
    () => history(3, 3, 'ib2 ia1 ca1 ra1').ir('a'),
    0
)
check(
    '03 cancellation uses open A balance after B leaves',
    () => history(3, 3, 'cb3 ca1').doc.items[0].total,
    2.33
)
check('04 refund does not increase billed A balance', () => history(3, 3, 'ia1 cb3 ra1').ir('a'), 0)
check(
    '05 next invoice avoids a negative merchandise line',
    () => history(4, 2, 'ia2 ib1 ra1 ia1').doc.items[0].total,
    1
)
check(
    '06 deferred shipping is not included in the goods bill',
    () => act(purchase(), 'invoice', [row(10)]).total,
    10
)
check(
    '07 separate shipping bill after goods are invoiced',
    () => {
        const o = purchase()
        act(o, 'invoice', o.items)
        return act(o, 'invoice', [], 3).total
    },
    3
)
