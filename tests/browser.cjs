const { chromium } = require(process.cwd() + "/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ headless: true });
  const errors = [];
  try {
    for (const role of ["owner", "customer", "cashier", "rider", "admin"]) {
      const p = await b.newPage({
        viewport:
          role === "customer"
            ? { width: 390, height: 844 }
            : { width: 1400, height: 900 },
      });
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(12000);
      await p.goto("http://localhost:3000");
      await p.getByRole("button", { name: role, exact: true }).click();
      await p.locator("aside").waitFor();
      if (role === "owner") await p.getByText("Sales today").waitFor();
      if (role === "owner") {
        await p
          .getByRole("button", { name: "Orders", exact: true })
          .last()
          .click();
        await p.getByText("Daily breakdown").click();
        await p.getByText("2 orders", { exact: true }).first().waitFor();
      }
      if (role === "customer" || role === "cashier") {
        if (
          await p
            .locator(".chips button")
            .evaluateAll((nodes) =>
              nodes.some((n) => n.scrollWidth > n.clientWidth + 1),
            )
        )
          throw Error("Clipped category labels");
        await p.getByText("+ Add").first().click();
        if (role === "customer")
          await p.locator("[name=address]").fill("Demo street Pune");
        if (role === "customer") await p.getByText("View basket").click();
        await p.locator("#checkout").click();
        await p.locator("details").first().waitFor();
      }
      if (await p.evaluate(() => document.body.scrollWidth > innerWidth))
        throw Error(role + " viewport overflow");
      if (errors.length) throw Error(errors.join("; "));
      console.log(role, "passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
