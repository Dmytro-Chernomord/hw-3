# Compute stock from movements instead of storing it

A product's stock is the sum of its movements and is not kept in a column of its own. Movements are never edited or deleted, so they are the single source of truth and the stock can never disagree with the history. A stored value would be faster to read, but every write would have to keep it in step. The cost is a sum over a product's movements on each read, which we expect to be acceptable for a small shop with an index on the product.
