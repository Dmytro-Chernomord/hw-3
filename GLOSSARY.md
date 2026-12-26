# Inventory

The inventory of a small shop and the people who work with it.

## Language

**Employee**:
A person who works in the warehouse and can log in. Each employee has exactly one role.
_Avoid_: User, worker, account

**Username**:
The unique, case-insensitive name that an employee logs in with. It is never given to another employee, even after deactivation.
_Avoid_: Login, email

**Admin**:
The role of an employee who can do everything a storekeeper can and also manages employees and products and corrects stock.
_Avoid_: Administrator, manager, superuser

**Storekeeper**:
The role of an employee who views products and stock and records goods entering and leaving the warehouse.
_Avoid_: Warehouse worker, clerk

**Deactivated employee**:
An employee who can no longer log in but whose record is kept.
_Avoid_: Deleted employee, blocked employee

**Session**:
The period during which an employee stays logged in on one client. It starts at login and lasts at most seven days; an employee can have several at once.
_Avoid_: Login, token

**Product**:
A kind of goods that the shop keeps in the warehouse, measured in exactly one unit.
_Avoid_: Item, article

**Movement**:
A permanent record of one change in a product's stock and of the employee who recorded it. It is never edited or deleted.
_Avoid_: Transaction, operation, stock change

**Stock**:
The quantity of a product that is in the warehouse now, as its movements add up. It is never negative.
_Avoid_: Balance, remainder, inventory level

**SKU**:
The unique, case-insensitive code that the shop gives to a product.
_Avoid_: Article number, product code

**Unit**:
The measure in which a product's quantities are counted: pieces, kilograms, litres or metres. Pieces are always whole; the others can be fractional.
_Avoid_: Measure, dimension

**Receipt**:
A movement that adds goods entering the warehouse to a product's stock.
_Avoid_: Delivery, arrival, income

**Issue**:
A movement that takes goods leaving the warehouse out of a product's stock, whatever the reason: sale, damage or own use. It is the "списання" of the original request.
_Avoid_: Write-off, expense, shipment

**Correction**:
A movement by which an admin raises or lowers a product's stock to make up for an earlier error. It always has a note that explains it.
_Avoid_: Adjustment, edit, reversal

**Minimum stock**:
The optional level below which a product needs reordering. Stock equal to the minimum is still enough.
_Avoid_: Reorder point, threshold, limit
