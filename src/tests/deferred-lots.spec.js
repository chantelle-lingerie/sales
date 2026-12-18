'use strict'
const x = require('../index')
const check = (name, run, expected) => test(name, () => expect(run()).toEqual(expected))

const row = (price, total = price, qty = 1, id = 'a') => ({ price, total, qty, id })

check(
    '20 preserve closest lot for a low target',
    () => {
        const lots = [1, 2, 3, 6].map((total, i) => ({ ...row(10, total), lot: i + 1 }))
        return x
            .minusItem({ qty: 3, total: 2 })(lots)
            .map((l) => l.lot)
    },
    [4]
)
