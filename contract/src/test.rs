use super::*;
use soroban_sdk::{
    testutils::{Address as _, MuxedAddress as _},
    token::StellarAssetClient,
    vec,
};
struct Fixture {
    e: Env,
    id: Address,
    buyer: Address,
    shop: Address,
    asset: Address,
}
impl Fixture {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        let buyer = Address::generate(&e);
        let shop = Address::generate(&e);
        let asset = e
            .register_stellar_asset_contract_v2(Address::generate(&e))
            .address();
        StellarAssetClient::new(&e, &asset).mint(&buyer, &10_000);
        let id = e.register(Checkout, (&asset, &shop, 24i128));
        Self {
            e,
            id,
            buyer,
            shop,
            asset,
        }
    }
    fn c(&self) -> CheckoutClient<'_> {
        CheckoutClient::new(&self.e, &self.id)
    }
    fn balance(&self, addr: &Address) -> i128 {
        TokenClient::new(&self.e, &self.asset).balance(addr)
    }
    fn leg(&self, i: u64, v: i128) -> (MuxedAddress, i128) {
        (MuxedAddress::new(&self.id, i), v)
    }
    fn pay(&self, id: u64, n: i128) {
        self.c().pay(&self.buyer, &vec![&self.e, self.leg(id, n)])
    }
}
#[test]
fn same_ticket_price_distinct_lanes_and_split_payment() {
    let f = Fixture::new();
    f.c().pay(
        &f.buyer,
        &vec![&f.e, f.leg(1, 24), f.leg(2, 30), f.leg(3, 8), f.leg(3, 16)],
    );
    assert_eq!(f.balance(&f.shop), 72);
    assert_eq!(f.balance(&f.id), 6);
    assert_eq!(f.c().get(&3).parts, 2);
    assert_eq!(f.c().get(&2).received, 30);
    assert_eq!(f.c().try_refund(&1, &f.buyer, &6), Err(Ok(Error::NoExcess)));
    f.c().refund(&2, &f.buyer, &6);
    assert_eq!(f.balance(&f.buyer), 9928);
    assert_eq!(f.balance(&f.id), 0);
}
#[test]
fn redirect_overclaim_underclaim_and_replay_are_denied() {
    let f = Fixture::new();
    f.pay(1, 30);
    assert_eq!(f.c().try_refund(&1, &f.shop, &6), Err(Ok(Error::Redirect)));
    for amount in [-1, 0, 5, 7, i128::MAX] {
        assert_eq!(
            f.c().try_refund(&1, &f.buyer, &amount),
            Err(Ok(Error::WrongAmount))
        )
    }
    assert_eq!(f.balance(&f.id), 6);
    f.c().refund(&1, &f.buyer, &6);
    assert_eq!(f.c().try_refund(&1, &f.buyer, &6), Err(Ok(Error::NoExcess)));
    assert_eq!(
        f.c().try_pay(&f.buyer, &vec![&f.e, f.leg(1, 24)]),
        Err(Ok(Error::Closed))
    );
    assert_eq!(f.c().try_cancel(&1), Err(Ok(Error::Closed)));
    assert_eq!(f.balance(&f.shop), 24);
}
#[test]
fn reject_nonpositive_amount_bad_lane_and_empty_batch() {
    let f = Fixture::new();
    for n in [-1, 0] {
        assert_eq!(
            f.c().try_pay(&f.buyer, &vec![&f.e, f.leg(1, n)]),
            Err(Ok(Error::InvalidAmount))
        )
    }
    for addr in [MuxedAddress::from(&f.id), MuxedAddress::new(&f.shop, 1)] {
        assert_eq!(
            f.c().try_pay(&f.buyer, &vec![&f.e, (addr, 12)]),
            Err(Ok(Error::WrongLane))
        );
    }
    assert_eq!(
        f.c().try_pay(&f.buyer, &vec![&f.e]),
        Err(Ok(Error::InvalidBatch))
    );
}
#[test]
fn partial_order_cannot_be_hijacked_or_refunded_as_excess() {
    let f = Fixture::new();
    f.pay(5, 21);
    assert_eq!(
        f.c()
            .try_pay(&Address::generate(&f.e), &vec![&f.e, f.leg(5, 3)]),
        Err(Ok(Error::WrongPayer))
    );
    assert_eq!(
        f.c().try_refund(&5, &f.buyer, &21),
        Err(Ok(Error::NoExcess))
    );
    f.c().cancel(&5);
    assert_eq!(f.balance(&f.buyer), 10000);
    assert_eq!(f.c().try_cancel(&5), Err(Ok(Error::Closed)));
    assert_eq!(
        f.c().try_pay(&f.buyer, &vec![&f.e, f.leg(5, 24)]),
        Err(Ok(Error::Closed))
    );
}
#[test]
fn invalid_last_leg_reverts_prior_transfers() {
    let f = Fixture::new();
    assert!(f
        .c()
        .try_pay(&f.buyer, &vec![&f.e, f.leg(2, 32), f.leg(2, 1)])
        .is_err());
    assert_eq!(f.balance(&f.shop), 0);
    assert_eq!(f.balance(&f.buyer), 10000);
    assert_eq!(f.c().try_get(&2), Err(Ok(Error::Missing)));
}
#[test]
fn auth_required_for_spending_and_cancelling_but_not_exact_return() {
    let f = Fixture::new();
    f.pay(1, 4);
    f.pay(2, 27);
    f.e.set_auths(&[]);
    assert!(f.c().try_pay(&f.buyer, &vec![&f.e, f.leg(3, 18)]).is_err());
    assert!(f.c().try_cancel(&1).is_err());
    f.c().refund(&2, &f.buyer, &3);
    assert_eq!(f.balance(&f.id), 4);
}
#[test]
fn conservation_for_varied_split_amounts() {
    for first in [1, 9, 23] {
        for last in [23, 24, 98] {
            let f = Fixture::new();
            f.pay(8, first);
            f.pay(8, last);
            let excess = first + last - 24;
            assert_eq!(f.balance(&f.id), excess);
            if excess > 0 {
                f.c().refund(&8, &f.buyer, &excess)
            }
            assert_eq!(f.balance(&f.buyer) + f.balance(&f.shop), 10000);
            assert_eq!(f.balance(&f.id), 0);
        }
    }
}
