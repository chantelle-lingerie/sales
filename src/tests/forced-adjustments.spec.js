'use strict'
const x = require('../index')
const check = (name, run, expected) => test(name, () => expect(run()).toEqual(expected))

const row = (price, total = price, qty = 1, id = 'a') => ({ price, total, qty, id })
const totals = (rows) => rows.map((r) => r.total)
const ordered = (rows) => totals(rows.slice().sort((a, b) => a.price - b.price))
const undo = (n, delta) =>
    ordered(
        x.spreadAdjustment(delta, x.spreadAdjustment(n, [row(5), row(10, 10, 1, 'b')]).next()).items
    )

check(
    '16 a gift does not invalidate a forced surcharge',
    () => ordered(x.spreadAdjustment(1, [row(0), row(10, 10, 1, 'b')]).next()),
    [0, 11]
)
check(
    '17 all-free forced amount uses quantities',
    () => totals(x.spreadAdjustment(4, [row(0), row(0, 0, 3, 'b')]).next()),
    [1, 3]
)
check('18 undo forced surcharge restores row ceilings', () => undo(3, -3), [5, 10])
check('19 undo forced negative balances restores row floors', () => undo(-17, 2), [0, 0])
