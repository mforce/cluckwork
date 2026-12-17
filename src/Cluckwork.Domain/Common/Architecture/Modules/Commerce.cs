namespace Cluckwork.Domain.Common.Architecture;

[ModuleOwner("Commerce", "module",
    Namespaces = [
        "Cluckwork.Domain.Modules.Commerce",
        "Cluckwork.Application.Modules.Commerce",
        "Cluckwork.Infrastructure.Modules.Commerce",
    ])]
[ModuleEdge(
    "Commerce", "EggOperations", "W",
    "FIFO egg stock. ConfirmSaleHandler and VoidSaleHandler lock, draw from and return egg lots through Egg Operations' IEggStock port, which adds the lot changes and Sale or Void movements to the confirm and void transactions and never saves (#854); SaleStockPlanSelection plans over the locked reservation. Commerce sees plans and lot ids, never EggLot. Products, order lines and confirm refusals read grades through IEggGradeLookup in CreateProductHandler, UpdateProductHandler, AddOrderItemHandler and ConfirmSaleHandler. Design 3.4 row Commerce -> Egg Ops = W. Commerce's EF configurations declare its foreign keys into Egg Operations' tables: ProductEggGradeMappingConfiguration and SalesOrderItemConfiguration to EggGrade, SalesOrderAllocationConfiguration to EggLot (#1097).",
    "Cluckwork.Application.Modules.Commerce.Catalog.CreateProduct.CreateProductHandler",
    "Cluckwork.Application.Modules.Commerce.Catalog.UpdateProduct.UpdateProductHandler",
    "Cluckwork.Application.Modules.Commerce.Sales.AddOrderItem.AddOrderItemHandler",
    "Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.ConfirmSaleHandler",
    "Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.SaleStockPlanSelection",
    "Cluckwork.Application.Modules.Commerce.Sales.VoidSale.VoidSaleHandler",
    "Cluckwork.Infrastructure.Modules.Commerce.Configurations.ProductEggGradeMappingConfiguration",
    "Cluckwork.Infrastructure.Modules.Commerce.Configurations.SalesOrderAllocationConfiguration",
    "Cluckwork.Infrastructure.Modules.Commerce.Configurations.SalesOrderItemConfiguration")]
[ModuleEdge(
    "Commerce", "Farm", "R",
    "Orders and products snapshot the farm's currency through Farm's IAccountRepository (CreateSalesOrderHandler, CreateProductHandler, UpdateProductHandler), with the sales-order path holding the FOR SHARE lock on the account row (#162) so an order cannot land in a denomination the farm is mid-flight out of; ConfirmSaleHandler also reads the farm's discount ceiling and worker sale-allocation policy off Account, and SalesOrder, SalesOrderItem and SaleConfirmationPolicy check lines against Farm's DiscountCeiling (#1608). ISaleActorLookup returns Farm's EffectiveAccountRole for the live role check at confirmation. Design 3.4 row Commerce -> Farm = R. PaymentRepository, ProductRepository and SalesOrderRepository implement Farm's ICurrencyBoundRowSource, so Farm's currency probe can ask whether their tables hold farm-currency amounts (#1097).",
    "Cluckwork.Application.Modules.Commerce.Catalog.CreateProduct.CreateProductHandler",
    "Cluckwork.Application.Modules.Commerce.Catalog.UpdateProduct.UpdateProductHandler",
    "Cluckwork.Application.Modules.Commerce.Contracts.ISaleActorLookup",
    "Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.ConfirmSaleHandler",
    "Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.SaleConfirmationPolicy",
    "Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale.SaleStockPlanSelection",
    "Cluckwork.Application.Modules.Commerce.Sales.CreateSalesOrder.CreateSalesOrderHandler",
    "Cluckwork.Domain.Modules.Commerce.Sales.SalesOrder",
    "Cluckwork.Domain.Modules.Commerce.Sales.SalesOrderItem",
    "Cluckwork.Infrastructure.Modules.Commerce.Repositories.PaymentRepository",
    "Cluckwork.Infrastructure.Modules.Commerce.Repositories.ProductRepository",
    "Cluckwork.Infrastructure.Modules.Commerce.Repositories.SalesOrderRepository")]
internal static class CommerceModuleRules { }
