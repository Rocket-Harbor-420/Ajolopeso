import csv
import io

from odoo.exceptions import ValidationError
from odoo.tests import tagged
from odoo.tests.common import TransactionCase


@tagged('post_install', '-at_install')
class TestReceiptImport(TransactionCase):
    def setUp(self):
        super().setUp()
        self.receipts = self.env['ajolopeso.evm.receipt']
        self.fields = ['id', 'order_reference', 'chain_id', 'transaction_hash', 'asset_type',
                       'token_contract', 'recipient', 'amount_asset_units', 'receipt_block', 'confirmations']
        self.headers = ['External ID', 'Order reference', 'Chain ID', 'Transaction hash', 'Asset type',
                        'Token contract', 'Recipient', 'Amount in asset units', 'Receipt block', 'Confirmations']
        self.row = ['__import__.ajolopeso_evm_8453_' + 'ab' * 32, 'ORDER-001', '8453',
                    '0x' + 'ab' * 32, 'token', '0x' + 'cd' * 20, '0x' + 'ef' * 20,
                    '0.000000000000000001', '12345678', '12']

    def import_rows(self, rows, dryrun=False):
        stream = io.StringIO(newline='')
        writer = csv.writer(stream, quoting=csv.QUOTE_ALL, lineterminator='\n')
        writer.writerow(self.headers)
        writer.writerows(rows)
        importer = self.env['base_import.import'].create({
            'res_model': self.receipts._name, 'file': stream.getvalue().encode('utf-8'),
            'file_name': 'receipts.csv', 'file_type': 'text/csv',
        })
        return importer.execute_import(self.fields, self.headers, {
            'has_headers': True, 'separator': ',', 'quoting': '"', 'encoding': 'utf-8',
        }, dryrun=dryrun)

    def test_csv_import_and_repeat(self):
        result = self.import_rows([self.row])
        self.assertFalse([m for m in result['messages'] if m['type'] == 'error'], result)
        self.assertEqual(len(result['ids']), 1)
        receipt = self.env.ref(self.row[0])
        self.assertEqual(receipt.amount_asset_units, self.row[7])
        self.assertEqual(receipt.state, 'review')
        repeated = self.import_rows([self.row])
        self.assertFalse([m for m in repeated['messages'] if m['type'] == 'error'], repeated)
        self.assertEqual(repeated['ids'], result['ids'])
        self.assertEqual(self.receipts.search_count([]), 1)

    def test_dry_run_and_invalid_data(self):
        result = self.import_rows([self.row], dryrun=True)
        self.assertFalse([m for m in result['messages'] if m['type'] == 'error'], result)
        self.assertEqual(self.receipts.search_count([]), 0)
        invalid = list(self.row)
        invalid[7] = '-1'
        result = self.import_rows([invalid])
        self.assertTrue([m for m in result['messages'] if m['type'] == 'error'], result)
        self.assertEqual(self.receipts.search_count([]), 0)

    def test_normalization_and_immutable_identity(self):
        values = dict(zip(self.fields[1:], self.row[1:]))
        values['chain_id'] = 8453
        values['confirmations'] = 12
        values['transaction_hash'] = '0x' + 'AB' * 32
        receipt = self.receipts.create(values)
        self.assertEqual(receipt.transaction_hash, self.row[3])
        with self.assertRaises(ValidationError):
            receipt.write({'order_reference': 'OTHER'})
        with self.assertRaises(ValidationError):
            receipt.write({'recipient': 'invalid'})

    def test_duplicate_with_different_external_id(self):
        first = self.import_rows([self.row])
        self.assertEqual(len(first['ids']), 1, first)
        duplicate = list(self.row)
        duplicate[0] = '__import__.different_receipt_id'
        duplicate[1] = 'ORDER-002'
        duplicate[3] = '0x' + 'AB' * 32
        result = self.import_rows([duplicate])
        self.assertTrue([m for m in result['messages'] if m['type'] == 'error'], result)
        self.assertEqual(self.receipts.search_count([]), 1)
