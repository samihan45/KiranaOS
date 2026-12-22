const { chromium } = require(process.cwd() + "/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ headless: true });
  try {
    for (const role of ["owner", "customer", "cashier", "rider", "admin"]) {
      const p = await b.newPage({
        viewport:
          role === "customer"
            ? { width: 390, height: 844 }
            : { width: 1400, height: 900 },
      });
      p.on("pageerror", (e) => console.log(e.message));
      p.setDefaultTimeout(12000);
      await p.goto("http://localhost:3000");
      await p.getByRole("button", { name: role, exact: true }).click();
      await p.locator("aside").waitFor();
      if (role === "owner") await p.getByText("Sales today").waitFor();
      if (role === "customer" || role === "cashier") {
        await p.getByText("+ Add").first().click();
        if (role === "customer")
          await p.locator("[name=address]").fill("Demo street Pune");
        await p.locator("#checkout").click();
        await p.locator("details").first().waitFor();
      }
      console.log(
        role,
        await p.evaluate(() => document.body.scrollWidth - innerWidth),
      );
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
