// Wallet identity and the Phoenix trading account behind it (SYS-02). Connection alone never authorizes a trade.
export { connect, disconnect, onAccountsChange, reconnect, signTransaction, solanaAccount, watchWallets } from "../../infrastructure/wallet/wallet-standard";
export { createAccountReader, decodeTraderAccount, type AccountReader } from "../../infrastructure/phoenix/account-adapter";
