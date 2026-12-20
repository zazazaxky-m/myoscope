package id.myoscope.auth.account;

import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/** limit/offset paging (the public API uses limit + offset, not page numbers). */
record OffsetPage(int offsetValue, int limit, Sort sort) implements Pageable {

    @Override
    public int getPageNumber() {
        return offsetValue / limit;
    }

    @Override
    public int getPageSize() {
        return limit;
    }

    @Override
    public long getOffset() {
        return offsetValue;
    }

    @Override
    public Sort getSort() {
        return sort;
    }

    @Override
    public Pageable next() {
        return new OffsetPage(offsetValue + limit, limit, sort);
    }

    @Override
    public Pageable previousOrFirst() {
        return new OffsetPage(Math.max(0, offsetValue - limit), limit, sort);
    }

    @Override
    public Pageable first() {
        return new OffsetPage(0, limit, sort);
    }

    @Override
    public Pageable withPage(int pageNumber) {
        return new OffsetPage(pageNumber * limit, limit, sort);
    }

    @Override
    public boolean hasPrevious() {
        return offsetValue > 0;
    }
}
