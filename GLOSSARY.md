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
The role of an employee who can do everything a storekeeper can and also manages employees.
_Avoid_: Administrator, manager, superuser

**Storekeeper**:
The role of an employee who works with the inventory but does not manage employees.
_Avoid_: Warehouse worker, clerk

**Deactivated employee**:
An employee who can no longer log in but whose record is kept.
_Avoid_: Deleted employee, blocked employee

**Session**:
The period during which an employee stays logged in on one client. It starts at login and lasts at most seven days; an employee can have several at once.
_Avoid_: Login, token
