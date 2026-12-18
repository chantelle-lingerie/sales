'use strict'
const x = require('../index')
const check = (name, run, expected) => test(name, () => expect(run()).toEqual(expected))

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
const totals = (rows) => rows.map((r) => r.total)

check(
    '08 shipping refund after a full merchandise refund',
    () => {
        const o = purchase()
        act(o, 'invoice', o.items, 3)
        act(o, 'refund', o.items)
        return act(o, 'refund', [], 3).total
    },
    3
)
check(
    '09 cancel shipping after canceling the only item',
    () => {
        const o = purchase()
        act(o, 'cancel', o.items)
        return act(o, 'cancel', [], 3).total
    },
    3
)
check(
    '10 fully discounted gift with payable freight',
    () => {
        const o = start([row(10, 0)], 3)
        return act(o, 'invoice', o.items, 3).total
    },
    3
)
check(
    '11 high half of 113 cents',
    () => x.takeItem(false)([row(1, 1.13, 2)], { qty: 1 })[0].total,
    0.57
)
check(
    '12 low half of 109 cents',
    () => x.takeItem(true)([row(1, 1.09, 2)], { qty: 1 })[0].total,
    0.54
)
check(
    '13 fixed freight cannot move the goods share',
    () => {
        const share = (s) =>
            x.cart.order(start([row(2, 4, 2)], s, x.addPrices(1.01, s)))({
                items: [row(2)],
                shipping: s
            }).total
        return [share(0), share(1)]
    },
    [0.51, 1.51]
)
check(
    '14 cumulative split tie follows high convention',
    () => totals(x.divideTotal({ total: 1.13, qty: 2 })),
    [0.57, 0.56]
)
check(
    '15 equal-weight discount tie is rounded away from zero',
    () => totals(x.spreadAdjustment(-0.09, [row(5, 2), row(5, 2, 1, 'b')]).items),
    [1.95, 1.96]
)

test('non-cent inputs keep legacy up and down conversions', () => {
    const rows = [{ qty: 2, total: 1.101 }]
    for (const low of [false, true]) expect(x.takeItem(low)(rows, { qty: 1 })[0].total).toBe(0.55)
})
test('custom three-place conversion does not inherit cent splits', () => {
    const round = (n) => +n.toFixed(3)
    expect(
        x.injectable
            .divideTotal(round)({ qty: 2, total: 1.002 })
            .map((r) => r.total)
    ).toEqual([0.501, 0.501])
})
test('legacy injected cart accepts an ordinary price function', () => {
    const make = x.injectable.cart.order({
        ap: x.addPrices,
        mp: x.minusPrice,
        dt: x.documents.total,
        ost: x.order.sales.total,
        oss: x.order.sales.shipping,
        osi: x.order.sales.items
    })
    const row = { price: 5, id: 'x', qty: 2, total: 10 }
    const o = { shipping: 1, total: 9, items: [row], invoiced: [], canceled: [], refunded: [] }
    expect(make(o)({ items: [{ ...row, qty: 1, total: 5 }], shipping: 1 }).total).toBe(5)
})
test('two complementary choices add up in opposite tie directions', () => {
    for (const n of [101, 125]) {
        const half = (lo) => x.takeItem(lo)([{ qty: 2, total: n / 100 }], { qty: 1 })[0].total
        expect(x.addPrices(half(true), half(false))).toBe(n / 100)
    }
})
