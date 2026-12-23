import { Total, Cart, CartItem, Order, addPrices, minusPrice, itemPrice, invariants, documents, order as o, cart as c } from '../../index'
import { deepFreeze } from '../deepFreeze'
import { scenario, checkDocument } from './sales'

describe('2 + 1: every 3rd cheapest product discounted', () => {
    describe('Reduced to 1 euro', () => {
        const promotionTotals = <U extends CartItem, C extends Cart<U>>(cart: C) => {
            const sorted = [...cart.items].sort(({ price: a }, { price: b }) => a - b)
            const result: { c: number, items: (U & Total)[] } = {
                c: Math.floor(cart.items.reduce((acc, { qty }) => acc + qty, 0) / 3),
                items: [] }
            for (const item of sorted) {
                if (result.c <= 0) {
                    result.items.push({ ...item, total: itemPrice(item) })
                } else if (result.c >= item.qty) {
                    result.items.push({ ...item, total: item.qty })
                } else {
                    result.items.push({ ...item, total: addPrices(result.c, itemPrice({ ...item, qty: item.qty - result.c })) })
                }
                result.c -= item.qty
            }
            return { ...cart, items: result.items, total: addPrices(cart.shipping, ...result.items.map(({ total }) => total)) }
        }

        const oneEuroRule = scenario(promotionTotals)

        describe('Has different items', () => {
            const items = [
                { id: 'a', price: 10, qty: 1 },
                { id: 'b', price: 5, qty: 1 },
                { id: 'c', price: 10, qty: 1 }]
            const { result: order, invoice: firstInvoiceCallback, cancel: firstCancelCallback, spreading: initialSpreading } = oneEuroRule({ shipping: 2.71, items })
            const orderItems = [...order.items].sort(({ id: a }, {id: b }) => a === b ? 0 : a === 'c' || b === 'a' ? 1 : -1)
            it('Correct order', () => {
                checkDocument(order, { shipping: 2.71, total: 23.71 })
            })

            const firstInvoiceData = { shipping: 2.71, items: [items[0], items[1]] }
            const firstInvoiceExpectations = { shipping: 2.71, total: 13.71, items: [
                { id: 'a', price: 10, qty: 1, total: 10 },
                { id: 'b', price: 5, qty: 1, total: 1 }] }
            const secondInvoiceData = { shipping: 2.71, items: [items[2]] }
            const cancelData = { shipping: 0, items: [items[2]] }
            const refundData = { shipping: 0, items: [items[0]] }

            it('Promotional calculations', () => {
                const cancelExpectations = { shipping: 0, total: 6, items: [orderItems[2]] }

                const firstCancelation = firstCancelCallback(promotionTotals, cancelData)
                checkDocument(firstCancelation.result, cancelExpectations)
                // invoice the rest: promotion was canceled
                checkDocument(firstCancelation.invoice(promotionTotals, firstInvoiceData).result, { ...firstInvoiceExpectations, total: 17.71 })

                const firstInvoice = firstInvoiceCallback(promotionTotals, firstInvoiceData)
                checkDocument(firstInvoice.result, firstInvoiceExpectations)
                const cancelAfterInvoice = firstInvoice.cancel(promotionTotals, cancelData)
                checkDocument(cancelAfterInvoice.result, cancelExpectations)
                // Can invoice for promotion cancelation fee!
                const restInvoiced = cancelAfterInvoice.invoice(promotionTotals, { shipping: 0, items: [] })
                checkDocument(restInvoiced.result, { shipping: 0, items: [], total: 4 })
                expect(invariants.total(restInvoiced.order).ir).toBe(17.71)
                expect(invariants.total(restInvoiced.order).ci).toBe(0)

                const firstRefund = firstInvoice.refund(promotionTotals, refundData)
                checkDocument(firstRefund.result, { shipping: 0, total: 6, items: [orderItems[0]] })
                // cancel the rest: discount fee deducted from the refund
                checkDocument(firstRefund.cancel(promotionTotals, cancelData).result, { ...cancelExpectations, total: 10 })

                const secondInvoice = firstInvoice.invoice(promotionTotals, secondInvoiceData)
                checkDocument(secondInvoice.result, { shipping: 0, total: 10, items: [orderItems[2]] })

                const thirdInvoice = firstRefund.invoice(promotionTotals, secondInvoiceData)
                checkDocument(thirdInvoice.result, { shipping: 0, total: 10, items: [orderItems[2]] })

                const secondRefund = secondInvoice.refund(promotionTotals, refundData)
                checkDocument(secondRefund.result, { shipping: 0, total: 6, items: [orderItems[0]] })

                const thirdRefund = secondRefund.refund(promotionTotals, { shipping: 0, items: [items[1]]})
                checkDocument(thirdRefund.result, { shipping: 0, total: 5, items: [orderItems[1]] })
            })
            it('Spreading calculations', () => {
                const cancelExpectations = { shipping: 0, total: 10, items: [orderItems[2]] }

                const firstCancelation = firstCancelCallback(initialSpreading, cancelData)
                checkDocument(firstCancelation.result, cancelExpectations)
                checkDocument(firstCancelation.invoice(firstCancelation.spreading, firstInvoiceData).result, firstInvoiceExpectations)

                const firstInvoice = firstInvoiceCallback(initialSpreading, firstInvoiceData)
                checkDocument(firstInvoice.result, firstInvoiceExpectations)
                checkDocument(firstInvoice.cancel(firstInvoice.spreading, cancelData).result, cancelExpectations)

                const firstRefund = firstInvoice.refund(firstInvoice.spreading, refundData)
                checkDocument(firstRefund.result, { shipping: 0, total: 10, items: [orderItems[0]] })
                checkDocument(firstRefund.cancel(firstRefund.spreading, cancelData).result, cancelExpectations)

                const secondInvoice = firstInvoice.invoice(firstInvoice.spreading, secondInvoiceData)
                checkDocument(secondInvoice.result, { shipping: 0, total: 10, items: [orderItems[2]] })

                const thirdInvoice = firstRefund.invoice(firstRefund.spreading, secondInvoiceData)
                checkDocument(thirdInvoice.result, { shipping: 0, total: 10, items: [orderItems[2]] })

                const secondRefund = secondInvoice.refund(secondInvoice.spreading, refundData)
                checkDocument(secondRefund.result, { shipping: 0, total: 10, items: [orderItems[0]] })

                const thirdRefund = secondRefund.refund(secondRefund.spreading, { shipping: 0, items: [items[1]]})
                checkDocument(thirdRefund.result, { shipping: 0, total: 1, items: [orderItems[1]] })
            })
        })
        describe('Has same item', () => {
            const { result: order, invoice: firstInvoiceCallback, cancel: firstCancelCallback, spreading: initialSpreading } = oneEuroRule({ shipping: 2.71, items: [{ id: 'a', price: 10, qty: 3 }] })
            it('Correct order', () => {
                checkDocument(order, { shipping: 2.71, total: 23.71 })
            })

            const firstInvoiceData = { shipping: 2.71, items: [{ id: 'a', qty: 2, price: 10 }] }
            const secondInvoiceData = { shipping: 2.71, items: [{ id: 'a', qty: 1, price: 10 }] }
            const cancelData = { shipping: 0, items: [{ id: 'a', qty: 1, price: 10 }] }
            const refundData = { shipping: 0, items: [{ id: 'a', qty: 1, price: 10 }] }

            it('Promotional calculations', () => {
                // same item: can have the first invoice higher as it is without promotion
                const firstInvoiceExpectations = { shipping: 2.71, total: 22.71, items: [
                    { id: 'a', price: 10, qty: 2, total: 20 }] }
                const secondInvoiceExpectations = { shipping: 0, total: 1, items: [
                    { id: 'a', qty: 1, price: 10, total: 1 }] }
                const cancelExpectations = { shipping: 0, total: 1, items: [{ id: 'a', qty: 1, price: 10, total: 1 }] }

                const firstCancelation = firstCancelCallback(promotionTotals, cancelData)
                checkDocument(firstCancelation.result, cancelExpectations)
                checkDocument(firstCancelation.invoice(promotionTotals, firstInvoiceData).result, firstInvoiceExpectations)

                const firstInvoice = firstInvoiceCallback(promotionTotals, firstInvoiceData)
                checkDocument(firstInvoice.result, firstInvoiceExpectations)
                checkDocument(firstInvoice.cancel(promotionTotals, cancelData).result, cancelExpectations)

                const firstRefund = firstInvoice.refund(promotionTotals, refundData)
                checkDocument(firstRefund.result, { shipping: 0, total: 1, items: [{ id: 'a', qty: 1, price: 10, total: 1 }] })
                const secondCancelation = firstRefund.cancel(promotionTotals, cancelData)
                checkDocument(secondCancelation.result, { ...cancelExpectations, total: 1 })
                // refund the rest: adjustment to the fist refund after cancelation
                const refundFee = secondCancelation.refund(promotionTotals, { shipping: 0, items: [] })
                checkDocument(refundFee.result, { shipping: 0, items: [], total: 9 })
                expect(invariants.total(refundFee.order).ir).toBe(12.71)
                expect(invariants.total(refundFee.order).ci).toBe(0)

                const secondInvoice = firstInvoice.invoice(promotionTotals, secondInvoiceData)
                checkDocument(secondInvoice.result, secondInvoiceExpectations)

                const thirdInvoice = firstRefund.invoice(promotionTotals, secondInvoiceData)
                checkDocument(thirdInvoice.result, secondInvoiceExpectations)

                const secondRefund = secondInvoice.refund(promotionTotals, refundData)
                checkDocument(secondRefund.result, { shipping: 0, total: 1, items: [{ id: 'a', qty: 1, price: 10, total: 1 }] })

                const thirdRefund = secondRefund.refund(promotionTotals, refundData)
                checkDocument(thirdRefund.result, { shipping: 0, total: 10, items: [{ id: 'a', qty: 1, price: 10, total: 10 }] })
            })
            it('Spreading calculations', () => {
                const firstInvoiceExpectations = { shipping: 2.71, total: 16.71, items: [
                    { id: 'a', price: 10, qty: 2, total: 14 }] }
                const secondInvoiceExpectations = { shipping: 0, total: 7, items: [
                    { id: 'a', qty: 1, price: 10, total: 7 }] }
                const cancelExpectations = { shipping: 0, total: 7, items: [{ id: 'a', qty: 1, price: 10, total: 7 }] }

                const firstCancelation = firstCancelCallback(initialSpreading, cancelData)
                checkDocument(firstCancelation.result, cancelExpectations)
                checkDocument(firstCancelation.invoice(firstCancelation.spreading, firstInvoiceData).result, firstInvoiceExpectations)

                const firstInvoice = firstInvoiceCallback(initialSpreading, firstInvoiceData)
                checkDocument(firstInvoice.result, firstInvoiceExpectations)
                checkDocument(firstInvoice.cancel(firstInvoice.spreading, cancelData).result, cancelExpectations)

                const firstRefund = firstInvoice.refund(firstInvoice.spreading, refundData)
                checkDocument(firstRefund.result, { shipping: 0, total: 7, items: [{ id: 'a', qty: 1, price: 10, total: 7 }] })
                checkDocument(firstRefund.cancel(firstRefund.spreading, cancelData).result, cancelExpectations)

                const secondInvoice = firstInvoice.invoice(firstInvoice.spreading, secondInvoiceData)
                checkDocument(secondInvoice.result, secondInvoiceExpectations)

                const thirdInvoice = firstRefund.invoice(firstRefund.spreading, secondInvoiceData)
                checkDocument(thirdInvoice.result, secondInvoiceExpectations)

                const secondRefund = secondInvoice.refund(secondInvoice.spreading, refundData)
                checkDocument(secondRefund.result, { shipping: 0, total: 7, items: [{ id: 'a', qty: 1, price: 10, total: 7 }] })

                const thirdRefund = secondRefund.refund(secondRefund.spreading, refundData)
                checkDocument(thirdRefund.result, { shipping: 0, total: 7, items: [{ id: 'a', qty: 1, price: 10, total: 7 }] })
            })
        })
        describe('Discount moves to another item', () => {
            const a = { id: 'a', price: 5, qty: 1 }
            const b = { id: 'b', price: 10, qty: 3 }
            const { result: order, invoice: firstInvoiceCallback, spreading: initialSpreading } = oneEuroRule({ shipping: 0, items: [a, b] })
            const checkInvariants = <T extends Order<Cart<CartItem & Total> & Total>>(order: T) => {
                const total = invariants.total(order)
                const itemsTotal = invariants.items.total(order)
                const itemsQty = invariants.items.qty(order)
                // named values: a failure shows which invariant is negative, e.g. "b total IR: -9"
                const values: [string, number][] = [['total CI', total.ci], ['total IR', total.ir],
                    ...itemsTotal.ci.map(({ id, total }): [string, number] => [`${id} total CI`, total]),
                    ...itemsTotal.ir.map(({ id, total }): [string, number] => [`${id} total IR`, total]),
                    ...itemsQty.ci.map(({ id, qty }): [string, number] => [`${id} qty CI`, qty]),
                    ...itemsQty.ir.map(({ id, qty }): [string, number] => [`${id} qty IR`, qty])]
                expect(values.filter(([, value]) => value < 0).map(([name, value]) => `${name}: ${value}`)).toEqual([]) }
            // Fee invoice for the promotion cancellation, built manually with the public API:
            // an invoice with no items gives 0, so the library can't create this document today.
            // Alternative (breaking change of the public API): the refund operation itself returns
            // 2 documents - this fee invoice and the refund, which includes it.
            // See the TODO about "extra refund" per items in src/injectable/order.ts (refund total).
            const feeInvoice = <T extends Order<Cart<CartItem & Total> & Total>>(state: T, refundCart: Total) => {
                const sales = o.sales.total(state)
                // T(r) = T(CR) - T(Cart) exceeds IR: the fee is the part of the refund, which was not invoiced
                // (this order has no shipping, so the shipping terms of the refund total are left out)
                const fee = minusPrice(minusPrice(sales.cr, refundCart.total), sales.ir)
                // fee lines: not invoiced amounts of items without quantity left to invoice
                const totalCI = invariants.items.total(state).ci
                const qtyCI = invariants.items.qty(state).ci
                return {
                    shipping: 0,
                    items: state.items
                        .map(item => ({ ...item, qty: 0, total: totalCI.find(({ id }) => id === item.id)?.total ?? 0 }))
                        .filter(({ id, total }) => total !== 0 && qtyCI.find(item => item.id === id)?.qty === 0),
                    total: fee } }
            const refundData = { shipping: 0, items: [b] }
            it('Correct order', () => {
                checkDocument(order, { shipping: 0, total: 31, items: [{ ...a, total: 1 }, { ...b, total: 30 }] })
            })

            it('Promotional calculations', () => {
                // 1. Invoice B x3: alone in the cart, one B gets the discount
                const firstInvoice = firstInvoiceCallback(promotionTotals, { shipping: 0, items: [b] })
                checkDocument(firstInvoice.result, { shipping: 0, total: 21, items: [{ ...b, total: 21 }] })
                checkInvariants(firstInvoice.order)
                // the discount moved from A to B: 9 euro stay not invoiced on B, with no B left to invoice
                expect(invariants.items.qty(firstInvoice.order).ci.find(({ id }) => id === 'b')?.qty).toBe(0)
                expect(invariants.items.total(firstInvoice.order).ci.find(({ id }) => id === 'b')?.total).toBe(9)

                // 2. Fee invoice for the promotion cancellation (see feeInvoice above)
                const fee = feeInvoice(firstInvoice.order, promotionTotals(o.total(firstInvoice.order).refund(refundData)))
                checkDocument(fee, { shipping: 0, total: 5, items: [{ ...b, qty: 0, total: 9 }] })
                const feeInvoiced = deepFreeze({ ...firstInvoice.order, invoiced: [...firstInvoice.order.invoiced, fee] })
                checkInvariants(feeInvoiced)

                // 3. Refund B x3: the refund includes the fee invoice, B line keeps its order total
                const refundRequest = o.total(feeInvoiced).refund(refundData)
                const refund = refundRequest.total(promotionTotals(refundRequest))
                checkDocument(refund, { shipping: 0, total: 26, items: [{ ...b, total: 30 }] })
                const refunded = deepFreeze({ ...feeInvoiced, refunded: [...feeInvoiced.refunded, refund] })
                checkInvariants(refunded)
                expect(minusPrice(documents.total(refunded.invoiced), documents.total(refunded.refunded))).toBe(0)

                // 4. Invoice A: no promotion for one item, no adjustment needed afterwards
                const invoiceRequest = o.total(refunded).invoice({ shipping: 0, items: [a] })
                const invoice = invoiceRequest.total(promotionTotals(invoiceRequest))
                checkDocument(invoice, { shipping: 0, total: 5, items: [{ ...a, total: 1 }] })
                const invoiced = deepFreeze({ ...refunded, invoiced: [...refunded.invoiced, invoice] })
                checkInvariants(invoiced)
                expect(invariants.total(invoiced).ci).toBe(0)
                expect(minusPrice(documents.total(invoiced.invoiced), documents.total(invoiced.refunded))).toBe(5)
            })
            it('Spreading calculations', () => {
                // 1. Invoice B x3: the discount stays spread as in the order (on A), B is invoiced without it
                const firstInvoice = firstInvoiceCallback(initialSpreading, { shipping: 0, items: [b] })
                checkDocument(firstInvoice.result, { shipping: 0, total: 30, items: [{ ...b, total: 30 }] })
                checkInvariants(firstInvoice.order)

                // 2. Fee invoice: nothing to invoice, the refund doesn't exceed the invoiced amount
                const fee = feeInvoice(firstInvoice.order, firstInvoice.spreading(o.total(firstInvoice.order).refund(refundData)))
                checkDocument(fee, { shipping: 0, total: 0, items: [] })
                const feeInvoiced = deepFreeze({ ...firstInvoice.order, invoiced: [...firstInvoice.order.invoiced, fee] })
                checkInvariants(feeInvoiced)

                // 3. Refund B x3: everything invoiced is refunded
                const refundRequest = o.total(feeInvoiced).refund(refundData)
                const refund = refundRequest.total(c.order(feeInvoiced)(refundRequest))
                checkDocument(refund, { shipping: 0, total: 30, items: [{ ...b, total: 30 }] })
                const refunded = deepFreeze({ ...feeInvoiced, refunded: [...feeInvoiced.refunded, refund] })
                checkInvariants(refunded)
                expect(minusPrice(documents.total(refunded.invoiced), documents.total(refunded.refunded))).toBe(0)

                // 4. Invoice A: the spread discount stays on A - the user gets item A with the discounted price
                const invoiceRequest = o.total(refunded).invoice({ shipping: 0, items: [a] })
                const invoice = invoiceRequest.total(c.order(refunded)(invoiceRequest))
                checkDocument(invoice, { shipping: 0, total: 1, items: [{ ...a, total: 1 }] })
                const invoiced = deepFreeze({ ...refunded, invoiced: [...refunded.invoiced, invoice] })
                checkInvariants(invoiced)
                expect(invariants.total(invoiced).ci).toBe(0)
                expect(minusPrice(documents.total(invoiced.invoiced), documents.total(invoiced.refunded))).toBe(1)
            })
        })
    })
})