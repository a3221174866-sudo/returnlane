#![no_std]
//! One fixed-price checkout per deployment. Amounts are integer stroops.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    Address, Env, MuxedAddress, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Settings {
    pub token: Address,
    pub merchant: Address,
    pub price: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub payer: Address,
    pub received: i128,
    pub settled: i128,
    pub returned: i128,
    pub parts: u32,
    pub cancelled: bool,
}

#[contractevent]
pub struct Movement {
    #[topic]
    pub id: u64,
    pub payer: Address,
    pub deposit: i128,
    pub payout: i128,
    pub refund: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    WrongLane = 2,
    WrongPayer = 3,
    Closed = 4,
    Missing = 5,
    Redirect = 6,
    NoExcess = 7,
    WrongAmount = 8,
    InvalidBatch = 9,
    Overflow = 10,
}

#[contract]
pub struct Checkout;

fn store(e: &Env, id: u64, o: &Order, deposit: i128, payout: i128, refund: i128) {
    let db = e.storage().persistent();
    db.set(&id, o);
    db.extend_ttl(&id, 200_000, 500_000);
    e.storage().instance().extend_ttl(200_000, 500_000);
    Movement {
        id,
        payer: o.payer.clone(),
        deposit,
        payout,
        refund,
    }
    .publish(e);
}

#[contractimpl]
impl Checkout {
    pub fn __constructor(
        e: Env,
        token: Address,
        merchant: Address,
        price: i128,
    ) -> Result<(), Error> {
        if price <= 0 || merchant == e.current_contract_address() {
            return Err(Error::InvalidAmount);
        }
        e.storage().instance().set(
            &(),
            &Settings {
                token,
                merchant,
                price,
            },
        );
        Ok(())
    }

    pub fn settings(e: Env) -> Settings {
        e.storage().instance().get(&()).unwrap()
    }

    pub fn get(e: Env, id: u64) -> Result<Order, Error> {
        e.storage().persistent().get(&id).ok_or(Error::Missing)
    }

    /// Accept one or more signed installments. The SAC emits to_muxed_id on each.
    /// A direct token transfer does not invoke this method and earns no order credit.
    pub fn pay(e: Env, payer: Address, legs: Vec<(MuxedAddress, i128)>) -> Result<(), Error> {
        if legs.is_empty() || legs.len() > 6 {
            return Err(Error::InvalidBatch);
        }
        let cfg = Self::settings(e.clone());
        let vault = e.current_contract_address();
        if payer == vault || payer == cfg.merchant {
            return Err(Error::WrongPayer);
        }
        payer.require_auth();
        let token = TokenClient::new(&e, &cfg.token);
        for (lane, amount) in legs {
            if amount <= 0 {
                return Err(Error::InvalidAmount);
            }
            if lane.address() != vault {
                return Err(Error::WrongLane);
            }
            let id = lane.id().ok_or(Error::WrongLane)?;
            let mut o: Order = e.storage().persistent().get(&id).unwrap_or(Order {
                payer: payer.clone(),
                received: 0,
                settled: 0,
                returned: 0,
                parts: 0,
                cancelled: false,
            });
            if o.payer != payer {
                return Err(Error::WrongPayer);
            }
            if o.cancelled || o.settled != 0 {
                return Err(Error::Closed);
            }
            o.received = o.received.checked_add(amount).ok_or(Error::Overflow)?;
            o.parts = o.parts.checked_add(1).ok_or(Error::Overflow)?;
            token.transfer(&payer, &lane, &amount);
            if o.received >= cfg.price {
                token.transfer(&vault, &cfg.merchant, &cfg.price);
                o.settled = cfg.price;
            }
            store(&e, id, &o, amount, o.settled, 0);
        }
        Ok(())
    }

    /// Permissionless execution, immutable payout. Any caller may cover the fee.
    pub fn refund(e: Env, id: u64, to: Address, amount: i128) -> Result<(), Error> {
        let mut o = Self::get(e.clone(), id)?;
        if to != o.payer {
            return Err(Error::Redirect);
        }
        let excess = o.received - o.settled - o.returned;
        if o.settled == 0 || excess <= 0 {
            return Err(Error::NoExcess);
        }
        if amount != excess {
            return Err(Error::WrongAmount);
        }
        o.returned += excess;
        let cfg = Self::settings(e.clone());
        store(&e, id, &o, 0, 0, excess);
        TokenClient::new(&e, &cfg.token).transfer(&e.current_contract_address(), &o.payer, &excess);
        Ok(())
    }

    /// An incomplete order remains recoverable by its authenticated payer.
    pub fn cancel(e: Env, id: u64) -> Result<(), Error> {
        let mut o = Self::get(e.clone(), id)?;
        if o.settled > 0 || o.cancelled {
            return Err(Error::Closed);
        }
        o.payer.require_auth();
        o.cancelled = true;
        o.returned = o.received;
        let cfg = Self::settings(e.clone());
        store(&e, id, &o, 0, 0, o.received);
        TokenClient::new(&e, &cfg.token).transfer(
            &e.current_contract_address(),
            &o.payer,
            &o.received,
        );
        Ok(())
    }
}

#[cfg(test)]
mod test;
