# 6. Stock is a ledger, not a number to update

**Context.** A single "quantity" column answers how much there is and never why. Two people changing it at once can also lose one of the changes.

**Decision.** Every change is a new line: start of the day, sale, purchase or count. The balance is the sum of the lines. The lines of a sale are written together with the last payment, and their key is the order and the ingredient, so a repeated request cannot take the ingredients out twice. A count writes the difference, not the total.

**Cost.** Reading the balance means adding lines up. For one restaurant that is instant. With years of history, a daily closing balance would be the next step.
