// Exact proportional cents where the operands and product fit safe integers.
// Retain legacy floating conversion for inputs outside that domain.
const rounding = (up: boolean) => {
    const convert = (price: number) => up ? Number.parseFloat(price.toFixed(2))
        : Number.parseFloat((Math.ceil(price * 100 - .5) / 100).toFixed(2))
    const share = (amount: number, part: number, whole: number, moneyWeights: boolean) => {
        const scale = moneyWeights ? 100 : 1
        const units = Math.round(Math.abs(amount) * 100)
        const n = Math.round(part * scale)
        const d = Math.round(whole * scale)
        const product = units * n
        if (units / 100 !== Math.abs(amount) || n / scale !== part || d / scale !== whole ||
            n < 0 || d <= 0 || ![units, n, d, product].every(Number.isSafeInteger))
            return convert(amount * part / whole)
        const rem = product % d
        const increment = rem > d - rem || (up && rem === d - rem)
        const cents = (product - rem) / d + (increment ? 1 : 0)
        return cents === 0 ? 0 : Math.sign(amount) * cents / 100
    }
    return Object.assign(convert, { share })
}

export const numberToPriceUpDown_ = { up: rounding(true), down: rounding(false) }
export const proportionalPrice = (net: number, subtotal: number, basis: number) =>
    numberToPriceUpDown_.up.share(net, subtotal, basis, true)
