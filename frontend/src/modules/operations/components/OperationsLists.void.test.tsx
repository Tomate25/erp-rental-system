import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DispatchHistory, ReturnHistory } from './OperationsLists';

const dispatchRecord = {
  id: 'd-1',
  codigo: 'ACTA-ENT-0034',
  contratoId: 'c-1',
  fechaDespacho: '2026-12-23T15:18:11.000Z',
  estadoEntrega: 'ENTREGADO_EN_OBRA',
  operadorNombre: 'Luis',
  contrato: { id: 'c-1', codigo: 'CTR-2026-0034', cliente: { nombre: 'Cliente Test' } },
  items: [{ id: 'di-1', cantidad: 68, equipo: { codigo: '02-70', descripcion: 'BARUL NARANJA' } }],
};

const swapDispatchRecord = {
  ...dispatchRecord,
  id: 'd-2',
  codigo: 'ACTA-ENT-0056',
  actaEntregaData: { tipoActa: 'SUSTITUCION' },
};

const returnRecord = {
  id: 'r-1',
  codigo: 'ACTA-REC-0031',
  contratoId: 'c-1',
  fechaDevolucion: '2026-12-29T21:07:01.000Z',
  recibidoPor: 'Luis Rodríguez',
  contrato: { id: 'c-1', codigo: 'CTR-2026-0034', cliente: { nombre: 'Cliente Test' } },
  items: [{ id: 'dd-1', cantidadRetornada: 13, equipo: { codigo: '02-70', descripcion: 'BARUL NARANJA' } }],
};

const swapReturnRecord = {
  ...returnRecord,
  id: 'r-2',
  codigo: 'ACTA-REC-0023',
  actaRetornoData: { tipoRetorno: 'SUSTITUCION' },
};

describe('OperationsLists void action visibility', () => {
  it('hides Anular button when onVoid is not provided (regular operations users)', () => {
    const dispatchHtml = renderToStaticMarkup(
      <DispatchHistory
        despachos={[dispatchRecord]}
        pendingUnitsByContract={new Map()}
        openingRetornoId={null}
        onOpenRetorno={() => {}}
        onPrint={() => {}}
      />,
    );
    const returnHtml = renderToStaticMarkup(
      <ReturnHistory retornos={[returnRecord]} onPrint={() => {}} />,
    );

    expect(dispatchHtml).not.toContain('Anular');
    expect(returnHtml).not.toContain('Anular');
  });

  it('shows Anular button for authorized users only on non-substitution actas', () => {
    const dispatchHtml = renderToStaticMarkup(
      <DispatchHistory
        despachos={[dispatchRecord, swapDispatchRecord]}
        pendingUnitsByContract={new Map()}
        openingRetornoId={null}
        onOpenRetorno={() => {}}
        onPrint={() => {}}
        onVoid={() => {}}
      />,
    );
    const returnHtml = renderToStaticMarkup(
      <ReturnHistory
        retornos={[returnRecord, swapReturnRecord]}
        onPrint={() => {}}
        onVoid={() => {}}
      />,
    );

    expect((dispatchHtml.match(/Anular</g) || []).length).toBe(1);
    expect((returnHtml.match(/Anular</g) || []).length).toBe(1);
  });
});
