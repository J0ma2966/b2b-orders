import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, DefinitionList, PageHeader } from "@/components/ui";
import QRCode from "qrcode";
import { OrderItems, ShopOrderHistory, ShopOrderMoney } from "@/components/orders/order-view";
import { CancelOrderForm, ConfirmReceiptQr, ForcedDecisionForm, RepeatOrderForm, RequestCancelForm } from "@/components/orders/shop-forms";
import { ForcedNotice } from "@/components/orders/order-notes";
import { ShopMoneyNote } from "@/components/orders/shop-money";
import { db } from "@/lib/db";
import { requireShop } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { formatPhone } from "@/lib/phone";
import { CLOSED, forcedState, ORDER_CHANGED, PAYMENT_LABEL, RECEIVED, shopCanCancel, shopCanRequestCancel } from "@/lib/order-core";
import { FlashToast } from "@/components/ui/toast";
import { orderEvents } from "@/lib/orders";
import { isTracked, OrderTracker, StatusChip } from "@/components/shop/order-tracker";

export default async function ShopOrderPage({ params, searchParams }: PageProps<"/shop/orders/[id]">) {
  const [ctx, t] = await Promise.all([requireShop(), getT()]);
  const { id } = await params;
  const sp = await searchParams;
  const order = await db.order.findUnique({
    where: { id },
    include: { supplier: true, courier: true, items: { include: { bonusPromotion: true, productUnit: { select: { product: { select: { photoPaths: true } } } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!order || order.shopId !== ctx.shop.id || order.status === "DRAFT") notFound();
  const [events, changes] = await Promise.all([
    orderEvents(order.id),
    // Что поставщик поменял, пока магазин не смотрел (уведомление гаснет при открытии заказа)
    db.notification.findMany({
      where: { userId: ctx.auth.user.id, readAt: null, type: ORDER_CHANGED, entity: "Order", entityId: order.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, title: true, body: true },
    }),
  ]);
  const placedEvent = events.find((e) => e.fromStatus === "DRAFT");
  const qr = order.status === "IN_TRANSIT" && order.qrToken && !order.qrUsedAt ? await QRCode.toDataURL(`B2B-ORDER:${order.qrToken}`, { width: 512, margin: 1 }) : null;
  const owner = ctx.membership.role === "OWNER";
  const forced = CLOSED.includes(order.status) ? "none" : forcedState(order);
  // Общий долг перед поставщиком сотруднику не показываем (М6)
  const account = owner ? await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId: order.shopId, supplierId: order.supplierId } } }) : null;
  return (
    <>
      <PageHeader
        title={t("Заказ №{n}", { n: order.number })}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusChip status={order.status} />
            <Link href={`/shop/suppliers/${order.supplierId}`} className="inline-flex min-h-9 items-center rounded-full border border-black/15 bg-surface px-3.5 text-sm font-semibold text-ink">{order.supplier.displayName}</Link>
          </span>
        }
      />
      <div className="space-y-4">
        {sp.placed && (
          <FlashToast
            param="placed"
            tone="success"
            title={t("Заказ №{n} оформлен", { n: order.number })}
            body={t("Товар зарезервирован, поставщик получил уведомление")}
          />
        )}
        {changes.length > 0 && (
          <Alert tone="warning">
            <div className="font-semibold" data-testid="order-changed-alert">{t("Поставщик изменил заказ")}</div>
            <ul className="mt-1 list-disc pl-5">
              {changes.map((c) => (
                <li key={c.id} className="first-letter:uppercase">{t(c.title.replace(/^Заказ №\d+: /, ""))}{c.body ? `: ${t(c.body)}` : ""}</li>
              ))}
            </ul>
          </Alert>
        )}
        {sp.placed && <Alert tone="success">{t("Заказ оформлен, товар зарезервирован. Поставщик получил уведомление.")}</Alert>}
        {sp.placed && placedEvent?.comment && <Alert tone="warning">{placedEvent.comment}</Alert>}
        <ForcedNotice items={order.items} viewer="shop" state={forced} requestedAt={order.forcedRequestedAt} className={forced === "pending" ? "ring-2 ring-amber-400" : undefined}>
          {forced === "pending" &&
            (owner ? <ForcedDecisionForm orderId={order.id} /> : <p className="text-sm text-gray-600">{t("Ответить может владелец магазина.")}</p>)}
        </ForcedNotice>
        {account && !CLOSED.includes(order.status) && <ShopMoneyNote balance={Number(account.balance)} viewer="shop" />}
        {order.cancelReason && (
          <Alert tone="error">
            {t(order.cancelledBy === "SHOP" ? "Вы отменили заказ {date}. Причина: {reason}" : order.cancelledBy === "PLATFORM" ? "Заказ отменён автоматически {date}. Причина: {reason}" : "Поставщик отменил заказ {date}. Причина: {reason}", { date: t.dateTime(order.cancelledAt), reason: order.cancelReason })}
          </Alert>
        )}
        {order.status === "NEEDS_CONFIRMATION" && <Alert tone="warning">{t("Вы попросили отменить заказ: {reason}. Ждём решения поставщика.", { reason: order.cancelRequestReason })}</Alert>}
        {order.status === "NOT_DELIVERED" && order.problemNote && <Alert tone="error">{t("Заказ не доставлен: {note}", { note: order.problemNote })}</Alert>}
        {isTracked(order.status) && (
          <Card className="sm:py-5">
            <OrderTracker status={order.status} />
          </Card>
        )}
        {qr && (
          <Card className="ring-2 ring-accent">
            <ConfirmReceiptQr dataUrl={qr} code={order.qrToken!} />
          </Card>
        )}
        {RECEIVED.includes(order.status) && (
          <div className="flex flex-wrap gap-2">
            <Link className="rounded-full bg-surface px-4 py-2 text-sm font-medium ring-1 ring-black/10 hover:ring-brand-500" href={`/documents/orders/${order.id}/receipt`}>{t("🧾 Чек")}</Link>
            <Link className="rounded-full bg-surface px-4 py-2 text-sm font-medium ring-1 ring-black/10 hover:ring-brand-500" href={`/documents/orders/${order.id}/invoice`}>{t("📄 Накладная")}</Link>
            <Link className="rounded-full bg-surface px-4 py-2 text-sm font-medium ring-1 ring-black/10 hover:ring-brand-500" href={`/shop/replacements/new?order=${order.id}`}>{t("🔁 Заявка на замену")}</Link>
          </div>
        )}
        {CLOSED.includes(order.status) && <RepeatOrderForm orderId={order.id} />}
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <OrderItems items={order.items} total={order.total} />
            <ShopOrderMoney o={order} currentBalance={account && RECEIVED.includes(order.status) ? Number(account.balance) : undefined} />
            <Card>
              <h2 className="mb-3 font-semibold">{t("История")}</h2>
              <ShopOrderHistory events={events} />
            </Card>
          </div>
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <DefinitionList
                items={[
                  ["Оформлен", t.dateTime(order.placedAt)],
                  ["Оплата", order.paymentMethod ? t(PAYMENT_LABEL[order.paymentMethod]) : null],
                  ["Адрес", order.deliveryAddress],
                  ["Контакт", order.contactName && `${order.contactName}, ${formatPhone(order.contactPhone ?? "")}`],
                  ["Желаемая дата", order.deliveryDate ? t.date(order.deliveryDate) : null],
                  ["Доставщик", order.courier ? <>{t.person(order.courier.fullName)}, <a className="font-semibold text-ink underline underline-offset-4" href={`tel:${order.courier.phone}`}>{formatPhone(order.courier.phone)}</a></> : null],
                  ["Комментарий", order.comment],
                ]}
              />
            </Card>
            {owner && shopCanRequestCancel(order.status) && (
              <Card>
                <h2 className="mb-3 font-semibold">{t("Отмена заказа")}</h2>
                <RequestCancelForm orderId={order.id} />
              </Card>
            )}
            {owner && shopCanCancel(order.status) && (
              <Card>
                <h2 className="mb-3 font-semibold">{t("Отмена заказа")}</h2>
                <CancelOrderForm
 orderId={order.id} />
              </Card>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
