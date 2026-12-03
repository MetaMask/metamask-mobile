# Collectibles search

Catalogue search sends the debounced pack name and selected MetaMask category to
Collectibles API. Wallet history and Greatest Hits also filter on the server
before ordering or paging. Query keys include both filters.

Opening search from My Collection searches names on the current wallet's last
complete collection. Category selection uses the API's canonical `categoryId`.
Cards with no mapped category remain visible under All. Typing does not refresh
holdings, write a filtered snapshot, or change the total insured value.

Unified search can also show public cards from already loaded Greatest Hits and
pack inventories. These previews do not establish ownership. Searching never
fetches additional pack inventories. Resetting the wallet clears those results.
