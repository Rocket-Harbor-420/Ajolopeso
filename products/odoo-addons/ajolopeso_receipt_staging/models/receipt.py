import re
from decimal import Decimal, InvalidOperation

from odoo import api, fields, models, _
from odoo.exceptions import ValidationError


class Receipt(models.Model):
    _name = 'ajolopeso.evm.receipt'
    _description = 'Ajolopeso EVM receipt review'
    _rec_name = 'order_reference'
    _order = 'id desc'

    order_reference = fields.Char(string='Order reference', required=True)
    chain_id = fields.Integer(string='Chain ID', required=True)
    transaction_hash = fields.Char(string='Transaction hash', required=True, index=True)
    asset_type = fields.Selection([('native', 'native'), ('token', 'token')], string='Asset type', required=True)
    token_contract = fields.Char(string='Token contract')
    recipient = fields.Char(string='Recipient', required=True)
    amount_asset_units = fields.Char(string='Amount in asset units', required=True,
                                     help='Exact decimal text from the verified receipt.')
    receipt_block = fields.Char(string='Receipt block', required=True)
    confirmations = fields.Integer(string='Confirmations', required=True)
    state = fields.Selection([('review', 'Pending review')], default='review', required=True, readonly=True)

    _sql_constraints = [
        ('chain_transaction_unique', 'unique(chain_id, transaction_hash)',
         'This transaction is already staged for this chain.'),
    ]

    @api.model
    def _normalize_values(self, values):
        values = dict(values)
        for field in ('transaction_hash', 'token_contract', 'recipient'):
            if values.get(field):
                values[field] = values[field].strip().lower()
        return values

    @api.model_create_multi
    def create(self, vals_list):
        return super().create([self._normalize_values(vals) for vals in vals_list])

    def write(self, vals):
        vals = self._normalize_values(vals)
        for record in self:
            for field in ('order_reference', 'chain_id', 'transaction_hash'):
                if field in vals and vals[field] != record[field]:
                    raise ValidationError(_('Receipt identity cannot be changed.'))
        return super().write(vals)

    @api.constrains('chain_id', 'transaction_hash', 'asset_type', 'token_contract', 'recipient',
                    'amount_asset_units', 'receipt_block', 'confirmations', 'order_reference')
    def _check_receipt(self):
        for record in self:
            if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}', record.order_reference or ''):
                raise ValidationError(_('Invalid order reference.'))
            if record.chain_id <= 0 or not re.fullmatch(r'0x[0-9a-f]{64}', record.transaction_hash or ''):
                raise ValidationError(_('Invalid chain ID or transaction hash.'))
            if not re.fullmatch(r'0x[0-9a-f]{40}', record.recipient or ''):
                raise ValidationError(_('Invalid recipient address.'))
            if record.asset_type == 'token' and not re.fullmatch(r'0x[0-9a-f]{40}', record.token_contract or ''):
                raise ValidationError(_('A token receipt requires a valid token contract.'))
            if record.asset_type == 'native' and record.token_contract:
                raise ValidationError(_('A native receipt cannot have a token contract.'))
            amount = record.amount_asset_units or ''
            try:
                valid_amount = bool(re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', amount)) and Decimal(amount) > 0
            except InvalidOperation:
                valid_amount = False
            if not valid_amount or not re.fullmatch(r'[0-9]+', record.receipt_block or '') or record.confirmations < 1:
                raise ValidationError(_('Invalid amount, block or confirmation count.'))
