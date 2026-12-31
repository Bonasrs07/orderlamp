# Business rules

The tests in `test/` cover the rules that touch orders, money and stock.

**Tables and orders**
- A table opens only while the cash drawer is open, and has one open order at a time.
- The item keeps the price of the moment it was ordered, even when the menu changes later.
- Drinks skip the kitchen and are ready at once.
- An order with nothing in it can be discarded.

**Kitchen**
- A dish goes from waiting to cooking to ready, one step at a time. The waiter marks it as served.
- A dish that is already paid still shows in the kitchen until it is ready.

**Cancelling**
- The waiter cancels what the kitchen has not started. After that, only the manager does.
- Every cancellation has a written reason.
- After the first payment, the bill cannot go down.

**Payment**
- The 10% service charge is optional and changes only before the first payment.
- A bill splits into up to six payments, by cash, card or Pix, and the last one settles it.
- A payment never goes above what is due. The order closes by itself when nothing is left.

**Cash drawer**
- One drawer at a time. It cannot close while a table is open.
- The cashier counts first. The expected amount appears after closing, so the count is honest.

**Menu**
- The manager changes a price, adds a product or takes one off for the day. A product that is off cannot be ordered.
- The cost of a dish comes from its recipe and the last purchase prices. Above 35% of the price, the screen marks it.

**Stock**
- A closed order takes the ingredients of its recipes out, once, even if the last payment arrives twice.
- A purchase adds, and may change the last price. A count corrects the balance and needs a reason.
- The balance may go below zero. That means the shelf was not counted, and hiding it would hide the mistake.
- At zero an item is out. Below its minimum it is low.

**Reports**
- Sales count when the order closes. The numbers are the same in Today, in Reports and in what the assistant reads.
- Cancelled items show who cancelled and why. Closed drawers show the difference.

**Who does what**

| | Waiter | Kitchen | Cashier | Manager |
| --- | --- | --- | --- | --- |
| Open tables, send and serve | yes | | | yes |
| Start and finish dishes | | yes | | yes |
| Take payments, cash drawer | | | yes | yes |
| Cancel a started dish | | | | yes |
| Today, reports, menu, stock | | | | yes |
| Ask about the manual and the menu | yes | yes | yes | yes |
| Ask about sales, costs and stock | | | | yes |
